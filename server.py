"""Loopback instrument. All source reads are restricted to fixed captures and checkout paths."""

import gzip
import json
import mimetypes
import os
import secrets
import subprocess
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass, field
from decimal import ROUND_FLOOR, Decimal, InvalidOperation
from functools import cache, lru_cache
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

import belief
import captures
import chart
import forecast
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
    "bedside.css",
    "bedside.js",
    "slate.js",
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


@cache
def pilot():
    return belief.belief()


@cache
def prediction(key):
    subject, action = captures.BEDSIDE_KEYS[key]
    data = pilot()
    case = data["cases"][subject]
    cones = case["cones"]
    # Each of the 64 draws is a predicted change since the maneuver, never an inside amount.
    rows = [sorted(draw[i][0] for draw in cones[action]) for i in range(len(cones["times"]))]
    bins = {
        (round(obs["bpm"]), round(obs["pressure"] / 2))
        for obs in (data["cases"][twin]["observed"] for twin in data["twins"])
    }
    return {
        "schema": data["schema"],
        "claim": data["claim"],
        "ambiguous": len(bins) == 1,
        "rank": case["rank"],
        "quantiles": case["quantiles"],
        "reserve": {
            "times": [case["at"] + t for t in cones["times"]],
            "median": [(r[31] + r[32]) / 2 for r in rows],
            "q05": [r[3] for r in rows],
            "q95": [r[60] for r in rows],
        },
        "forecast": forecast.project(key),
    }


@lru_cache(maxsize=20)
def artifact(path):
    if path == "/api/belief":
        return encode(pilot())
    if path == "/api/index":
        return encode(captures.index())
    key = path.removeprefix("/api/unveil/")
    recording = captures.replay(key)
    if key in captures.BEDSIDE_KEYS:
        subject, _ = captures.BEDSIDE_KEYS[key]
        recording["history"] = pilot()["cases"][subject]["history"]
    return encode(recording)


@dataclass
class Session:
    encounter: str = field(default_factory=lambda: secrets.token_hex(8))
    sight: str = "veil"
    spectator: bool = False
    reader: str = field(default_factory=lambda: secrets.token_urlsafe(32))


sessions = {}
readers = {}
anonymous = Session("anonymous")


def bedside(key, session, now, *, tick=False, tree=False, payload=None):
    subject, _ = captures.BEDSIDE_KEYS[key]
    patient = ("A-" if subject == "novel_03" else "B-") + session.encounter
    lens = captures.bedside_lens(key)
    end = lens["t"][-1]
    now = min(now, end)
    if payload is not None:
        with lock:
            if session.spectator:
                raise PermissionError
            return chart.write(patient, now, payload)
    if tree:
        return chart.tree(patient, now, lens)
    wave = captures.bedside_lens("wave")
    wave_time = min(now, wave["t"][-1])
    facts = {
        "as_of": now,
        "ended": now == end,
        "observations": captures.arrived(lens, now, 30 if tick else None),
        "wave": {**captures.arrived(wave, wave_time, 12), "end": wave_time},
        "chart": chart.read(patient, now, lens, tick=tick),
    }
    if not tick:
        facts["belief"] = prediction(key) if now >= 300 else None
    return facts


def cursor(query):
    params = parse_qs(query, keep_blank_values=True)
    if len(params.get("as_of", [])) != 1:
        raise ValueError("Supply one as_of time in seconds")
    try:
        now = Decimal(params["as_of"][0])
        if not now.is_finite() or now < 0:
            raise ValueError("Invalid as_of time")
        # CW stores nanoseconds. Rounding up would admit a reading from the next instant.
        seconds = now.quantize(Decimal("1e-9"), rounding=ROUND_FLOOR)
    except InvalidOperation:
        raise ValueError("Invalid as_of time") from None
    return float(seconds), params.get("tick") == ["1"]


class Handler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"
    disable_nagle_algorithm = True

    def do_GET(self):
        self.handle_route()

    def do_POST(self):
        self.handle_route()

    def handle_route(self):
        host = self.headers.get("Host", "")
        if host.split(":")[0] not in ("127.0.0.1", "localhost"):
            return self.send_error(403)
        if self.headers.get("Origin", "http://" + host) != "http://" + host:
            return self.send_error(403)
        try:
            target = urlsplit(self.path)
            if self.command == "GET" and target.path in ASSETS:
                file = ROOT / ASSETS[target.path]
                return self.reply(
                    file.read_bytes(), mime=mimetypes.guess_type(file)[0] or "application/octet-stream"
                )
            content = self.route(target)
        except (KeyError, FileNotFoundError):
            return self.send_error(404, "No such recording or asset")
        except PermissionError:
            return self.send_error(403, "Sight unavailable")
        except ValueError as e:
            return self.reply(encode({"error": str(e)}), status=400)
        except (OSError, RuntimeError, AssertionError, TypeError, IndexError, subprocess.SubprocessError) as e:
            self.log_error("%s", e)
            return self.send_error(500, "Cannot read recording")
        self.reply(content)

    def route(self, target):
        path = target.path
        post = self.command == "POST"
        if post:
            size = int(self.headers.get("Content-Length", "0"))
            if not 0 <= size <= 131072 or "Transfer-Encoding" in self.headers:
                raise ValueError("Invalid message length")
            body = self.rfile.read(size)
        with lock:
            token = self.headers.get("X-Session")
            session = sessions.get(token)
            reader = self.headers.get("X-Reader")
            if reader is not None:
                if post or token or not path.startswith("/api/bedside/") or reader not in readers:
                    raise PermissionError
                session = readers[reader]
            if post and path == "/api/session/reset":
                token, session = secrets.token_urlsafe(32), Session()
                sessions[token] = readers[session.reader] = session
                return encode({"id": token, "reader": session.reader, "spectator": session.spectator})
            if post and path == "/api/session":
                if session is None:
                    token, session = secrets.token_urlsafe(32), Session()
                    sessions[token] = readers[session.reader] = session
                session.sight = "veil"
                return encode({"id": token, "reader": session.reader, "spectator": session.spectator})
            if session is None:
                if post or token is not None:
                    raise PermissionError
                session = anonymous
            if post and path in ("/api/session/unveil", "/api/session/bench", "/api/session/veil"):
                session.sight = path.split("/")[-1]
                if session.sight != "veil":
                    session.spectator = True
                return encode({"sight": session.sight})
        if path.startswith("/api/bedside/"):
            key, _, surface = path.removeprefix("/api/bedside/").partition("/")
            if key not in captures.BEDSIDE_KEYS or surface not in (("chart",) if post else ("", "tree")):
                raise KeyError(path)
            now, tick = cursor(target.query)
            payload = json.loads(body) if post else None
            if post and not isinstance(payload, dict):
                raise ValueError("Expected a chart entry")
            return encode(bedside(key, session, now, tick=tick, tree=surface == "tree", payload=payload))
        privileged = path.startswith("/api/unveil/") or path in (
            "/api/index",
            "/api/belief",
            "/api/live",
            "/api/structure",
            "/api/tickets",
        )
        if post or not privileged:
            raise KeyError(path)
        if session.sight not in ("bench", "unveil"):
            raise PermissionError
        if path == "/api/live":
            return encode(live())
        if path == "/api/structure":
            return encode(structure.structure())
        if path == "/api/tickets":
            return encode(structure.tickets())
        return artifact(path)

    def reply(self, content, *, status=200, mime="application/json"):
        packed = mime == "application/json"
        if packed and "gzip" not in self.headers.get("Accept-Encoding", ""):
            content, packed = gzip.decompress(content), False
        self.send_response(status)
        if status != 200:
            self.send_header("Connection", "close")
        self.send_header("Cache-Control", "no-store" if mime == "application/json" else "no-cache")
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
