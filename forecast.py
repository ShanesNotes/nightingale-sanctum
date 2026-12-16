"""Approximate pressure horizon conditioned once at 300 s on the GP 19 pilot.

The pilot predicts response features. To put them on the 1 Hz pressure axis,
regress each second of the training curves on the early pressure-fall feature.
Keep a whole donor's residual together through time for each prediction draw.
"""

import json
import math
from functools import cache
from statistics import linear_regression, median

import belief
import captures

START = 300
BRANCHES = {"stand": "chal", "wait": "ctrl", "tilt": "diag_tilt", "sit": "diag_sit"}
METHOD = (
    "Approximate 1 Hz pressure projection at 300 s. 64 pilot draws with residuals from "
    "nine flat training histories. Pointwise 5th–95th percentiles, unvalidated."
)


def _pressure(case, branch):
    # Restrict file reads to the training split, including the shorter diagnostic captures.
    name = case["case_id"]
    if case["split"] != "train" or not name.startswith("train_"):
        raise ValueError("Pressure template outside training split")
    spec = (belief.ROOT / "specs" / name / f"{branch}_cap10.txt").read_bytes()
    home = belief.ROOT / "runs" / name / "cap10"
    (path,) = (p.parent for p in home.glob("*/spec.txt") if p.read_bytes() == spec)
    captures._verify(path, ["catalogue.txt", "spec.txt", "lens.npy"])
    catalogue = captures.GP["Catalogue"].parse((path / "catalogue.txt").read_text())
    captures._check(catalogue.lens[1] == (captures.GP["PRESSURE"], 10**9), "training pressure channel")
    _, width, cells = captures.GP["read_table"](path / "lens.npy", "Q")
    captures._check(width == 6, "training lens shape")
    stop = 338 if branch.startswith("diag_") else 605
    pressure = []
    for second in range(START, stop + 1):
        # Channel 1 is first at admission, where HR is absent.
        offset = second * 3 * width
        code, collected, available, tag, hi, _ = cells[offset : offset + width]
        value = captures.GP["as_double"](hi)
        captures._check(
            code == 1
            and collected == available == captures.ANCHOR + second * 10**9
            and tag == 0
            and math.isfinite(value),
            "training pressure",
        )
        pressure.append(value)
    return pressure


@cache
def _inputs():
    data, trained, _, hashes = belief._read()
    captures._check(hashes == json.loads(belief.CACHE.read_bytes())["source"]["sha256"], "forecast sources")
    training = []
    inputs = {}
    for case in data["cases"]:
        if case["posture_at_as_of"] != "flat" or case["challenge_ms"] != 305000:
            continue
        name = case["case_id"]
        if case["split"] == "train":
            training.append({k: case[k] for k in ("case_id", "split", "diag_targets")})
        elif name in belief.TWINS:
            snapshot = case["snapshot"]
            captures._check(
                snapshot["as_of_ns"] == START * 10**9
                and snapshot["grid_times_s"][-1] == START
                and snapshot["latest_collected_ns"] <= START * 10**9,
                "forecast origin",
            )
            prediction = belief._predictions(trained)[name]
            inputs[name] = (
                snapshot["aligned"]["blood_pressure"][-1],
                prediction["c_particles"],
                prediction["diag_particles"],
            )
    captures._check(len(training) == 9, "flat pressure training histories")
    return training, inputs


@cache
def _templates(action):
    training, _ = _inputs()
    rows = [_pressure(case, BRANCHES[action]) for case in training]
    # The same stand-response draw conditions the waiting baseline in every branch.
    if action == "wait":
        changes = [[v - row[0] for v in row] for row in rows]
        target = "stand"
    else:
        waits = _templates("wait")[0]
        changes = [[v - ref[i] for i, v in enumerate(row)] for row, ref in zip(rows, waits, strict=True)]
        target = action
    falls = [c["diag_targets"][target]["pressure_fall"] for c in training]
    slopes = [linear_regression(falls, values).slope for values in zip(*changes, strict=True)]
    return rows, changes, falls, slopes


def _paths(action, draws):
    _, changes, falls, slopes = _templates(action)
    for i, draw in enumerate(draws):
        donor = i % len(changes)
        # Fitted mean at the draw plus the donor residual. The intercept cancels.
        delta = draw["pressure_fall"] - falls[donor]
        yield [y + slope * delta for y, slope in zip(changes[donor], slopes, strict=True)]


@cache
def project(key):
    name, action = captures.BEDSIDE_KEYS[key]
    _, inputs = _inputs()
    anchor, stand, diagnostics = inputs[name]
    baseline = _paths("wait", stand)
    if action == "wait":
        changes = baseline
    else:
        draws = stand if action == "stand" else diagnostics[action]
        changes = (
            [wait[t] + value for t, value in enumerate(response)]
            for wait, response in zip(baseline, _paths(action, draws), strict=True)
        )
    paths = [[anchor, *(round(anchor + d, 3) for d in path[1:])] for path in changes]
    captures._check(len(paths) == 64, "pressure particle count")
    columns = [sorted(col) for col in zip(*paths, strict=True)]
    return {
        "times": list(range(START, START + len(columns))),
        "paths": paths,
        "q05": [col[3] for col in columns],
        "median": [median(col) for col in columns],
        "q95": [col[60] for col in columns],
        "method": METHOD,
    }
