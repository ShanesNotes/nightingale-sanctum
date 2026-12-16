"""Read-only views of synthetic Nightingale recordings. Each clock starts at its own admission."""

from __future__ import annotations

import csv
import hashlib
import io
import itertools
import json
import math
import re
import runpy
from bisect import bisect_left, bisect_right
from functools import cache
from pathlib import Path

ROOT = Path.home() / "nightingale"
LOG = Path.home() / "lanes/logs"
PILOT = LOG / "ng-generative-physiology/gp19-pilot"
AUDIT = LOG / "ng-generative-physiology/gp04-rerun/data/audit"
BEDSIDE = ROOT / "clinical-workspace/capture"
LOOP = LOG / "ng-wave-4/nc42-pr3/runs/four-ss-stand"
DRIFT = LOG / "ng-wave-5/nc110/probe"

# The project's own stdlib reader defines the catalogue offsets, compensated pairs and beat spans.
GP = runpy.run_path(str(ROOT / "tools/generative-physiology/capture.py"))
ANCHOR = GP["ANCHOR_NS"]


def _check(condition, what):
    if not condition:
        raise ValueError(f"Capture mismatch: {what}")


def _digest(path):
    with path.open("rb") as handle:
        return hashlib.file_digest(handle, "sha256").hexdigest()


@cache
def _runs():
    data = PILOT / "dataset.json"
    _check(_digest(data) == (PILOT / "dataset.sha256").read_text().split()[0], data)
    cases = {c["case_id"]: c for c in json.loads(data.read_text())["cases"]}
    runs = {}
    for key in ("novel_03", "novel_01"):
        case = cases[key]
        _check(case["challenge_posture"] == "stand", key)
        at = case["challenge_ms"] / 1000
        home = PILOT / "runs" / key / "cap10"
        for test, action, suffix in [
            ("chal", "Stand", ""),
            ("ctrl", "Wait", "_wait"),
            ("diag_sit", "Sit", "_sit"),
            ("diag_tilt", "Tilt", "_tilt"),
        ]:
            spec = (PILOT / "specs" / key / f"{test}_cap10.txt").read_bytes()
            (path,) = (p.parent for p in home.glob("*/spec.txt") if p.read_bytes() == spec)
            if test in ("ctrl", "chal"):
                _check(str(path) == case[test + "_dir"], f"{key} {test}")
            peer = key if test == "ctrl" else key + "_wait"
            runs[key + suffix] = (path, f"GP19 · {key} · {action}", at, peer)
    progress = {}
    for line in (AUDIT / "progress.txt").read_text().splitlines()[1:]:
        status, name, code = line.split()
        progress[name] = AUDIT / (code + (".fault" if status == "fault" else ""))
    summaries = {
        name: sha
        for sha, name in (line.split() for line in (AUDIT / "summaries.sha256").read_text().splitlines())
    }
    for key, title, at, peer in [
        ("B1", "Head-down to stand · NC 112", 510, None),
        ("D0", "Rest control", 300, "D1"),
        ("D1", "Sustained stand", 300, "D0"),
        ("C1", "Stand after rest", 330, "D0"),
        ("C3", "Repeat stand", 330, None),
    ]:
        path = progress[key]
        _check(_digest(path / "summary.txt") == summaries[f"{path.name}/summary.txt"], key)
        _check((path / "spec.txt").read_bytes() == (AUDIT / "specs" / f"{key}.txt").read_bytes(), key)
        runs[key] = (path, f"GP04 · {key} · {title}", at, peer)
    runs["chart"] = (BEDSIDE / "307caf19", "307caf19 · Mean observations", 60, None)
    runs["wave"] = (BEDSIDE / "c273a94e", "c273a94e · Arterial line", 60, None)
    (driver,) = (LOOP / "driver").glob("*/summary.txt")
    runs["loop"] = (driver.parent, "NC 42 · Four-vein prototype · Stand", 5, None)
    return runs


def _events(path, end):
    return [
        {"t": int(t) / 1000, "trunk": int(trunk) / 1000, "legs": legs}
        for t, trunk, legs in re.findall(
            r"^event at-ms (\d+) trunk (-?\d+) legs (\w+)$", (path / "spec.txt").read_text(), re.MULTILINE
        )
        if int(t) / 1000 <= end
    ]


@cache
def _meta(key):
    if key == "drift":
        return {
            "key": key,
            "title": "NC 110 · Tidal body · Salt drift",
            "end": 600,
            "at": 0,
            "events": [],
            "fault": None,
            "source": {
                "dir": str(DRIFT),
                "spec": "body-tidal",
                "commit": "bd5f6a3b",
                "sha256": {"body-tidal.tsv": _digest(DRIFT / "body-tidal.tsv")},
            },
        }
    path, title, at, peer = _runs()[key]
    summary = _summary(path)
    commit = summary.source_commit
    end = (int(summary.end["time_ns"]) - ANCHOR) / 1e9
    hashes = {name: digest for name, digest in summary.files.items() if (path / name).is_file()}
    hashes["summary.txt"] = _digest(path / "summary.txt")
    if key == "loop":
        commit = (LOOP / "run.txt").read_text().split()[1]
        hashes["../../trace.tsv"] = _digest(LOOP / "trace.tsv")
    if key in ("wave", "chart"):
        end = int(re.search(r"end-ms (\d+)", (path / "spec.txt").read_text())[1]) / 1000
    fault = summary.fault
    if fault:
        _check(end == fault.at_ns / 1e9, "fault clock")
        fault = {"kind": fault.kind, "detail": fault.detail, "t": end, "revision": int(summary.end["revision"])}
    return {
        "key": key,
        "title": title,
        "end": end,
        "at": at,
        "events": _events(path, end),
        "peer": peer,
        "fault": fault,
        "source": {
            "dir": str(path),
            "spec": summary.spec_id,
            "commit": commit,
            "packet": summary.packet,
            "seal": summary.last_seal,
            "sha256": hashes,
        },
    }


def index():
    """The fixed sources the server can expose. A capture with a different packet has its own clock."""
    return {key: _meta(key) for key in [*_runs(), "drift"]}


@cache
def _summary(path):
    summary = GP["Summary"].parse((path / "summary.txt").read_text())
    _check(summary.capture_version == str(GP["READS"]), path)
    _check(summary.spec_id.startswith(path.name.removesuffix(".fault")), path)
    return summary


def _verify(path, names):
    summary = _summary(path)
    for name in names:
        _check(_digest(path / name) == summary.files[name], path / name)


def _common_prefix(key, other):
    a, b = _runs()[key][0], _runs()[other][0]
    _verify(b, ["steps.npy"])
    _check(_summary(a).first_seal == _summary(b).first_seal, "prefix admission")
    steps = []
    for path in (a, b):
        n, width, cells = GP["read_table"](path / "steps.npy", "Q")
        _check(width == 7 and n == int(_summary(path).revisions), path)
        steps.append(cells)
    left, right = steps
    for i in range(0, min(len(left), len(right)), 7):
        if left[i : i + 7] != right[i : i + 7]:
            break
    else:
        raise ValueError("Expected two distinct branches")
    _check(i and left[i - 7] == i // 7, "no shared step")
    return {
        "peer": other,
        "steps": i // 7,
        "until": (left[i - 6] - ANCHOR) / 1e9,
        "seal": "".join(f"{v:016x}" for v in left[i - 4 : i]),
    }


POOLS = {
    "ra": "right atrium",
    "rv": "right ventricle",
    "la": "left atrium",
    "lv": "left ventricle",
    "central": "central veins",
    "pa": "pulmonary artery",
    "pv": "pulmonary vein",
    "arteries": "systemic arteries",
    "leg": "leg veins",
    "splanchnic": "splanchnic veins",
    "bladder": "bladder",
    "duct": "collecting duct",
    "tubule": "renal tubule",
}
BEDS = {
    "legBed": "leg bed",
    "lung": "pulmonary bed",
    "kidney": "glomerular bed",
    "peritubular": "peritubular bed",
    "gut": "splanchnic bed",
}
PRESSURES = {k + "p": "algebraic/CV/blood pressure/" + POOLS[k] for k in ("ra", "rv", "la", "lv")}
INTER = {k: "inter" if k == "legBed" else k + "Inter" for k in BEDS}
WATER = {
    **{k: f"amount/{v}/Lumen/Water" for k, v in POOLS.items()},
    **{k: f"amount/{v}/Plasma/Water" for k, v in BEDS.items()},
    **{INTER[k]: f"amount/{v}/Interstitium/Water" for k, v in BEDS.items()},
    **{k + "Cells": f"amount/{v}/Cells/Water" for k, v in BEDS.items()},
    "pleural": "amount/pleural space/Fluid/Water",
    "abdominal": "amount/abdominal space/Fluid/Water",
}
ROWS = {
    **WATER,
    "thermal": "amount/body/Thermal/Energy",
    "sym": "algebraic/NS/sympathetic traffic/body",
    "phase": "memory/CV/phase/body",
    "abp": GP["PRESSURE"],
    **PRESSURES,
}
UNITS = {
    **dict.fromkeys([*WATER, "stroke"], "mL"),
    **dict.fromkeys([*PRESSURES, "abp", "map"], "mmHg"),
    "t": "s",
    "hr": "bpm",
    "phase": "cycle",
    "sym": "ratio",
    "thermal": "engine energy",
    "flow": "mL/s",
    "filtration": "mL/s",
}


def _flows(edges):
    # Net signed water transferred in each recorded interval, divided by its exact duration.
    nodes = {v: k for k, v in (POOLS | BEDS).items()}
    # crates/ng-validate/src/slice.rs assigns supply, skin loss and urine to these three pools.
    boundaries = {"gut water": "intake>splanchnic", "skin water": "inter>skin", "urine": "bladder>urine"}
    flows, routes = {}, {}
    for column in edges.catalogue.columns:
        if "/Water/" not in column:
            continue
        owner, law, where, _, endpoint = column.split("/")
        if endpoint != "inside":
            name = boundaries[endpoint]
        elif owner == "FL" and law == "starling":
            bed = nodes[where]
            name = f"{bed}>{INTER[bed]}"
        else:
            a, b = where.split(">")
            source = INTER[nodes[a]] if law == "lymph" else nodes[a]
            name = f"{source}>{nodes[b]}"
        forward, reverse = edges.extent(column)
        times = edges.times_ns
        rates = [None]
        for i in range(1, len(times)):
            change = forward.difference(i, i - 1) - reverse.difference(i, i - 1)
            rates.append(round(change * 1e9 / (times[i] - times[i - 1]), 8))
        _check(name not in flows, column)
        flows[name] = rates
        routes[name] = column
    return {"flow": flows, "routes": routes}


def _closures(edges):
    """Largest edge residual / allowed bound by conserved quantity, as in GP04 audit.closure."""
    ratios = {}
    for ledger in edges.ledger():
        inv, into, out = ledger.inventory, ledger.inflow, ledger.outflow
        worst = ratios.get(ledger.book, 0)
        for i in range(1, edges.rows):
            # Keep the low limbs through cancellation, even when totals are large.
            pos = (*inv.parts(i), *into.parts(i - 1), *out.parts(i))
            neg = (*inv.parts(i - 1), *into.parts(i), *out.parts(i - 1))
            residual = abs(math.fsum((*pos, *(-x for x in neg))))
            scale = (
                abs(inv.at(i))
                + abs(inv.at(i - 1))
                + abs(into.difference(i, i - 1))
                + abs(out.difference(i, i - 1))
            )
            bound = 64 * 2.0**-52 * scale
            _check(residual <= bound, ledger.book)
            worst = max(worst, residual / bound if bound else 0)
        ratios[ledger.book] = worst
    return ratios


def _traffic(run, name):
    if name not in run.catalogue.sampled:
        return None
    # Bin to the last accepted sample before each 50 ms display instant.
    bins = {}
    for _, stamp, value in run.samples(name):
        bins[(stamp + 49_999_999) // 50_000_000] = (stamp / 1e9, value)
    return {"t": [t for t, _ in bins.values()], "value": [v for _, v in bins.values()]}


def _edges(key):
    path, _, _, peer = _runs()[key]
    summary = _summary(path)
    _verify(path, summary.files)
    cat = GP["Catalogue"].parse((path / "catalogue.txt").read_text())
    _check(cat.model == summary.model, "catalogue model")
    run = GP["RunData"](path, summary, cat)
    edges = run.edges()
    t = [ns / 1e9 for ns in edges.times_ns]
    _check(t[0] == 0 and t[-1] == _meta(key)["end"] and all(b > a for a, b in itertools.pairwise(t)), key)
    _check(len(run.beats) == int(summary.beats) == edges.beats, "beat count")
    _check(len(run.applied) == len(_meta(key)["events"]), "applied interventions")
    _check(set(WATER.values()) == {row for row in cat.rows if row.endswith("/Water")}, "water pools")
    values = {field: list(edges.value(row).hi) for field, row in ROWS.items()}
    columns = {"hr": [None, None], "map": [None, None], "stroke": [None, None], "filtration": [None, None]}
    pressure = edges.beat_means(GP["PRESSURE"])
    stroke = edges.beat_net_extents(GP["AORTIC_WATER"])
    for j, beat in enumerate(run.beats):
        _check((beat.start_s, beat.end_s) == (t[j + 1], t[j + 2]), "beat span")
        _check(
            GP["_close"](beat.arterial_pressure, pressure[j]) and GP["_close"](beat.stroke, stroke[j]),
            "beat and edge identity",
        )
        columns["hr"].append(beat.heart_rate_per_s * 60)
        columns["map"].append(beat.arterial_pressure)
        columns["stroke"].append(beat.stroke)
        columns["filtration"].append(beat.filtration)
    # The terminal edge may be a partial beat. Its last completed reading is still the prior beat.
    for col in columns.values():
        col.append(col[-1])
    return dict(
        **_meta(key),
        t=t,
        **values,
        **columns,
        units=UNITS,
        rev=list(edges.revisions),
        beats=edges.beats,
        pools=WATER,
        **_flows(edges),
        closure=_closures(edges),
        observations=_observations(key),
        traffic=_traffic(run, ROWS["sym"]),
        shared=_common_prefix(key, peer) if peer else None,
    )


def _observations(key):
    path = _runs()[key][0]
    wave = key == "wave"
    if key in ("wave", "chart"):
        _verify(path, ["spec.txt", "catalogue.txt", "lens.npy"] + (["lens.json"] if wave else []))
    cat = GP["Catalogue"].parse((path / "catalogue.txt").read_text())
    hz = 100 if wave else 1
    names = ("hr", "abp") if wave else ("hr", "map", "filtration")
    expected = ["algebraic/CV/rate/body", GP["PRESSURE"], "algebraic/RN/filtration/glomerular bed>renal tubule"]
    _check(cat.lens == tuple((row, 10**9 // hz) for row in expected[: len(names)]), "lens channels")
    if wave:
        lens = json.loads((path / "lens.json").read_text())
        _check(
            lens["spec_id"] == _summary(path).spec_id and int(lens["period_ns"]) == 10**9 // hz,
            "bedside lens period",
        )
    n, width, cells = GP["read_table"](path / "lens.npy", "Q")
    # In the arena captures only pressure and filtration report an absence at admission.
    missing_hr = int(key not in ("wave", "chart"))
    _check(width == 6 and n + missing_hr == len(names) * (hz * int(_meta(key)["end"]) + 1), "lens shape")
    data = {name: [] for name in ("t", "available", *names)}
    if missing_hr:
        data["hr"].append(None)
    for i in range(n):
        code, collected, available, tag, hi, lo = cells[6 * i : 6 * i + 6]
        ordinal, channel = divmod(i + missing_hr, len(names))
        _check(channel == code and collected == ANCHOR + ordinal * (10**9 // hz), "lens clock")
        _check(available == collected, "unexpected delayed observation")
        _check(tag == 0 or (not wave and ordinal == 0 and tag == 1 and not hi and not lo), "lens absence")
        if not channel or not i:
            data["t"].append((collected - ANCHOR) / 1e9)
            data["available"].append((available - ANCHOR) / 1e9)
        value = GP["as_double"](hi) * (60 if channel == 0 else 1)
        _check(math.isfinite(value), "nonfinite observation")
        data[names[channel]].append(None if tag else value)
    units = {name: UNITS[name] for name in ("t", *names)}
    if not wave:
        units["map"] = "mmHg assumed"
    return dict(**data, hz=hz, units=units, count=n)


def _loop():
    path = _runs()["loop"][0]
    _verify(path, ["spec.txt", "steps.npy"])
    columns = {
        "t": "t_s",
        "hr": "algebraic/CV/rate/body",
        **{
            k: ROWS[k]
            for k in (
                "phase",
                "abp",
                *PRESSURES,
                "ra",
                "rv",
                "la",
                "lv",
                "central",
                "leg",
                "pa",
                "pv",
                "arteries",
            )
        },
    }
    source = (LOOP / "trace.tsv").read_bytes()
    _check(
        hashlib.sha256(source).hexdigest() == _meta("loop")["source"]["sha256"]["../../trace.tsv"], "NC42 trace"
    )
    rows = csv.reader(io.StringIO(source.decode()), delimiter="\t")
    header = next(rows)
    selected = {k: header.index(v) for k, v in columns.items()}
    data = {k: [] for k in columns}
    n, width, cells = GP["read_table"](path / "steps.npy", "Q")
    for i, row in enumerate(rows):
        for k, col in selected.items():
            value = float(row[col]) * (60 if k == "hr" else 1)
            _check(math.isfinite(value), "NC42 step")
            data[k].append(value)
        _check(data["t"][-1] == (cells[i * width + 1] - ANCHOR) / 1e9, "NC42 step alignment")
    _check(n == len(data["t"]) and width == 7, "NC42 trace count")
    return dict(**_meta("loop"), **data, units={k: UNITS[k] for k in columns})


def _drift():
    # Native-contract 110's whole-body probe totals 48 sodium pools and 37 chloride pools.
    raw = (DRIFT / "body-tidal.tsv").read_bytes()
    _check(
        hashlib.sha256(raw).hexdigest() == _meta("drift")["source"]["sha256"]["body-tidal.tsv"], "NC110 trace"
    )
    rows = csv.reader(io.StringIO(raw.decode()), delimiter="\t")
    _check(next(rows) == ["t_ns", "phase", "sodium", "chloride"], "NC110 probe header")
    t, phase, sodium, chloride = [], [], [], []
    for ns, turn, na, cl in rows:
        if int(ns) >= len(t) * 50_000_000:
            t.append(int(ns) / 1e9)
            phase.append(float(turn))
            sodium.append(float(na))
            chloride.append(float(cl))
    _check(len(t) == 12001 and t[-1] == 600 and all(0 <= x <= 1 for x in phase), "NC110 sampling")
    return dict(
        **_meta("drift"),
        t=t,
        phase=phase,
        sodium=sodium,
        chloride=chloride,
        sampling="First accepted step on or after each 50 ms mark",
        units={"t": "s", "phase": "breath cycle", "sodium": "engine amount", "chloride": "engine amount"},
    )


def replay(key):
    if key == "drift":
        return _drift()
    if key == "loop":
        return _loop()
    if key in ("wave", "chart"):
        return dict(**_meta(key), **_observations(key))
    return _edges(key)


BEDSIDE_KEYS = {
    subject + suffix: (subject, suffix[1:] or "stand")
    for subject in ("novel_03", "novel_01")
    for suffix in ("", "_wait", "_sit", "_tilt")
}


@cache
def bedside_lens(key):
    """Read the lens directly. Its verification must not depend on opening the State replay."""
    if key != "wave":
        if key not in BEDSIDE_KEYS:
            raise KeyError(key)
        _verify(_runs()[key][0], ["spec.txt", "catalogue.txt", "lens.npy"])
    lens = _observations(key)
    channels = ("abp",) if key == "wave" else ("hr", "map")
    return {name: lens[name] for name in ("t", "available", "hz", *channels)}


def arrived(lens, seconds, window=None):
    """The pilot has no separate arrival log. Fall back to recorded availability."""
    first = bisect_left(lens["t"], seconds - window) if window else 0
    stop = bisect_right(lens["t"], seconds)
    arrivals = lens.get("arrived", lens["available"])
    rows = [i for i in range(first, stop) if max(lens["available"][i], arrivals[i]) <= seconds]
    channels = ("abp",) if "abp" in lens else ("hr", "map")
    return {
        "hz": lens["hz"],
        "arrived": [arrivals[i] for i in rows],
        **{key: [lens[key][i] for i in rows] for key in ("t", "available", *channels)},
    }
