"""Loopback instrument. All source reads are restricted to fixed captures and checkout paths."""

import gzip
import json
import mimetypes
import os
import subprocess
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from functools import lru_cache
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit

import belief
import captures
import structure

ROOT = Path(__file__).resolve().parent
REPO = Path.home() / "nightingale"
PORT = int(os.environ.get("PORT", "8765"))
ASSETS = {
    "/": "index.html",
    "/three.module.js": "node_modules/three/build/three.module.js",
    "/three.core.js": "node_modules/three/build/three.core.js",
}
for name in (
    "console.css",
    "app.js",
    "instruments.js",
    "forge.js",
    "views.js",
    "anatomy.js",
    "apparatus.js",
    "phase.js",
    "icon.svg",
):
    ASSETS["/" + name] = name
for path in ROOT.glob("node_modules/@fontsource/*/files/*-latin-*-normal.woff2"):
    ASSETS["/" + path.name] = str(path.relative_to(ROOT))


def command(*args):
    return subprocess.run(
        args,
        cwd=REPO,
        check=True,
        capture_output=True,
        timeout=9,
        text=True,
        env={
            **os.environ,
            "GH_PROMPT_DISABLED": "1",
            "GIT_OPTIONAL_LOCKS": "0",
            "PYTHONDONTWRITEBYTECODE": "1",
        },
    ).stdout.strip()


def git_data():
    worktrees = []
    for row in command("git", "worktree", "list", "--porcelain").split("\n\n"):
        fields = dict(line.partition(" ")[::2] for line in row.splitlines())
        worktrees.append(
            {
                "path": fields["worktree"],
                "branch": fields.get("branch", "detached").removeprefix("refs/heads/"),
                "sha": fields.get("HEAD", "")[:8],
            }
        )
    return {"head": command("git", "rev-parse", "HEAD"), "worktrees": worktrees}


def gpu():
    raw = command(
        "ssh",
        "-oBatchMode=yes",
        "-oStrictHostKeyChecking=yes",
        "-oConnectTimeout=3",
        "ryzen",
        "nvidia-smi --query-gpu=name,utilization.gpu,memory.used,memory.total,temperature.gpu --format=csv,noheader,nounits",
    )
    name, util, used, total, temp = raw.splitlines()[0].split(", ")
    return {"name": name, "util": float(util), "used": float(used), "total": float(total), "temp": float(temp)}


def cpu_ticks():
    c = list(map(int, Path("/proc/stat").read_text().splitlines()[0].split()[1:9]))
    return sum(c), c[3] + c[4]


def host():
    mem = {line.split(":")[0]: int(line.split()[1]) for line in Path("/proc/meminfo").read_text().splitlines()}
    start, idle = cpu_ticks()
    time.sleep(0.12)
    end, idle2 = cpu_ticks()
    return {
        "name": os.uname().nodename,
        "cores": os.cpu_count(),
        "cpu": round(100 * (1 - (idle2 - idle) / max(1, end - start)), 1),
        "used": (mem["MemTotal"] - mem["MemAvailable"]) / 1048576,
        "total": mem["MemTotal"] / 1048576,
        "load": os.getloadavg(),
    }


def prs():
    return json.loads(
        command(
            "gh", "pr", "list", "--state", "all", "--limit", "10", "--json", "number,title,state,updatedAt,url"
        )
    )


def safe_read(fn):
    try:
        return {"data": fn(), "at": time.time()}
    except (OSError, subprocess.SubprocessError, ValueError) as e:
        return {"error": type(e).__name__, "at": time.time()}


LIVE = {
    "git": (git_data, 20),
    "github": (prs, 90),
    "frontier": (structure.in_flight, 45),
    "gpu": (gpu, 10),
    "host": (host, 3),
}
pool = ThreadPoolExecutor(max_workers=6)
jobs = {}
lock = threading.Lock()


def live():
    with lock:
        for k, (fn, ttl) in LIVE.items():
            if k not in jobs or time.monotonic() - jobs[k][0] > ttl:
                jobs[k] = time.monotonic(), pool.submit(safe_read, fn)
        return {k: future.result() if future.done() else {"pending": True} for k, (_, future) in jobs.items()}


def encode(data):
    return gzip.compress(json.dumps(data, allow_nan=False, separators=(",", ":")).encode(), compresslevel=3)


@lru_cache(maxsize=16)
def artifact(path):
    if path == "/api/belief":
        return encode(belief.belief())
    if path == "/api/index":
        return encode(captures.index())
    key = path.removeprefix("/api/replay/")
    if key not in ("wave", "chart", "B1", "C1", "C3", "D0", "D1", "loop", "drift") and key not in [
        c + s for c in ("novel_03", "novel_01") for s in ("", "_wait", "_tilt", "_sit")
    ]:
        raise KeyError(path)
    return encode(captures.replay(key))


class Handler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def do_GET(self):
        if self.headers.get("Host", "").split(":")[0] not in ("127.0.0.1", "localhost"):
            return self.send_error(403)
        path = urlsplit(self.path).path
        mime = "application/json"
        packed = True
        try:
            if path in ASSETS:
                f = ROOT / ASSETS[path]
                content = f.read_bytes()
                mime = mimetypes.guess_type(f)[0] or "application/octet-stream"
                packed = False
            elif path == "/api/live":
                content = encode(live())
            elif path == "/api/structure":
                content = encode(structure.structure())
            elif path == "/api/tickets":
                content = encode(structure.tickets())
            elif path in ("/api/index", "/api/belief") or path.startswith("/api/replay/"):
                content = artifact(path)
            else:
                return self.send_error(404)
        except (KeyError, FileNotFoundError):
            return self.send_error(404, "No such recording or asset")
        except (ValueError, OSError, RuntimeError, AssertionError, TypeError, IndexError) as e:
            self.log_error("%s", e)
            return self.send_error(500, "Cannot read recording")
        if packed and "gzip" not in self.headers.get("Accept-Encoding", ""):
            content, packed = gzip.decompress(content), False
        self.send_response(200)
        self.send_header("Cache-Control", "no-store" if path.startswith("/api/") else "no-cache")
        self.send_header("Cross-Origin-Resource-Policy", "same-origin")
        self.send_header("Content-Type", mime)
        if packed:
            self.send_header("Content-Encoding", "gzip")
        self.send_header("Content-Length", str(len(content)))
        self.end_headers()
        try:
            self.wfile.write(content)
        except (BrokenPipeError, ConnectionResetError):
            pass


if __name__ == "__main__":
    server = ThreadingHTTPServer(("127.0.0.1", PORT), Handler)
    print(f"Nightingale Sanctum · http://127.0.0.1:{PORT}/", flush=True)
    server.serve_forever()
