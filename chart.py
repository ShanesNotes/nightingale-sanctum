"""One session chart per encounter, projected through clinical-workspace's own TypeScript."""

import json
import math
import subprocess
import threading
from copy import deepcopy
from functools import cache
from pathlib import Path
from uuid import uuid4

SECOND = 1_000_000_000
MONITOR = {"device": "synthetic-bedside-monitor", "boot": "recording"}
CHANNELS = {"hr": "HR", "map": "ABP mean"}
_lock = threading.Lock()
_versions = {}
_writes = {}


def _workspace(action, data=None):
    response = subprocess.run(
        ["node", Path(__file__).with_name("chart-tree.mjs")],
        input=json.dumps({"action": action, "data": data}, allow_nan=False),
        capture_output=True,
        check=False,
        text=True,
        timeout=10,
    )
    if response.returncode:
        raise RuntimeError(f"Clinical workspace unavailable: {response.stderr}")
    return json.loads(response.stdout)


@cache
def _catalog():
    return _workspace("catalog")


def _ns(seconds):
    if not math.isfinite(seconds) or seconds < 0 or seconds > (2**53 - 1) / SECOND:
        raise ValueError("Invalid chart time")
    return round(seconds * SECOND)


def _visible(history, now):
    known = [row for row in history if row["charted"] <= now]
    if known:
        return {**known[-1], "versions": len(known), "earlier": known[:-1]}
    return None


def _parse(patient, payload):
    if not isinstance(payload, dict) or not payload:
        raise ValueError("Expected a chart entry")
    amend = "entry" in payload or "replaces" in payload
    operation = "amendment" if amend else "new entry"
    fields = {"author", "kind", "content", "care", "writeId", "patient", "operation", "entry", "replaces"}
    if payload.keys() - fields or payload.get("operation", operation) != operation:
        raise ValueError("Only new entries and amendments are accepted")
    if payload.get("patient", patient) != patient:
        raise ValueError("Another patient")
    parsed = _workspace("write", {**payload, "patient": patient, "operation": operation})
    if not parsed["ok"]:
        raise ValueError(parsed["refusal"].get("reason", parsed["reason"]))
    return parsed["value"]


def write(patient, seconds, payload):
    """Take one CW new-entry or amendment request. Only the transport supplies charted time."""
    now = _ns(seconds)
    request = _parse(patient, payload)
    author = next(row for row in _catalog()["roster"] if row["id"] == request["author"])
    care = request["care"].get("at", now)
    if care > now:
        raise ValueError("Care time after now")
    token = (patient, request["writeId"])
    with _lock:
        records = _versions.setdefault(patient, {})
        if token in _writes:
            old, entry, taken = _writes[token]
            if taken > now or old != request:
                raise ValueError("Write id already in use")
            return {"kind": "taken", "entry": deepcopy(_visible(records[entry], now))}
        if any(history[-1]["charted"] > now for history in records.values()):
            raise ValueError("Chart time cannot go backwards")
        if request["operation"] == "amendment":
            entry = request["entry"]
            history = records.get(entry)
            if not history or history[-1]["charted"] > now:
                raise ValueError("No current version to amend at this time")
            previous = history[-1]
            if request["replaces"] != previous["number"]:
                raise ValueError("Not the current version")
            if request["kind"] != previous["kind"]:
                raise ValueError("Entry kind differs")
            if request["content"].get("vital") != previous["content"].get("vital"):
                raise ValueError("Amendment changes a fixed field")
        else:
            entry = str(uuid4())
            history = records[entry] = []
        history.append(
            {
                "entry": entry,
                "patient": patient,
                "kind": request["kind"],
                "content": request["content"],
                "author": author,
                "care": care,
                "charted": now,
                "number": len(history) + 1,
            }
        )
        _writes[token] = request, entry, now
        return {"kind": "taken", "entry": deepcopy(_visible(history, now))}


def _statements(obs, now):
    if not obs["t"]:
        return []
    at = _ns(obs["available"][0])
    first = _ns(obs.get("arrived", obs["available"])[0])
    if max(at, first) > now:
        return []
    channels = {
        row["vital"]: "sourced" if row["vital"] in CHANNELS.values() else "no source"
        for row in _catalog()["vitals"]
    }
    return [{**MONITOR, "at": at, "arrived": first, "sequence": 1, "channels": channels}]


def _monitor(obs, now, statements):
    # The recording has no independent transport log. Use availability as arrival unless supplied.
    arrivals = obs.get("arrived", obs["available"])
    sequence = 1
    readings = []
    seen = set()
    for i, t in enumerate(obs["t"]):
        collected = _ns(t)
        if collected > now:
            break
        available = _ns(obs["available"][i])
        arrived = _ns(arrivals[i])
        for channel, vital in CHANNELS.items():
            value = obs[channel][i]
            # captures._observations pads GP19's missing initial HR. There was no device message.
            if collected == 0 and channel == "hr" and value is None:
                continue
            sequence += 1
            if max(available, arrived) > now:
                continue
            readings.append(
                {
                    **MONITOR,
                    "sequence": sequence,
                    "vital": vital,
                    "collected": collected,
                    "available": available,
                    "arrived": arrived,
                    "value": {"kind": "absent", "reason": "not collected"}
                    if value is None
                    else {"kind": "present", "value": value},
                }
            )
            seen.add((vital, collected // SECOND))
    missing = []
    if statements:
        at = statements[0]["at"]
        for vital in CHANNELS.values():
            span = None
            for second in range((at + SECOND - 1) // SECOND, now // SECOND):
                if (vital, second) in seen:
                    span = None
                else:
                    if span is None:
                        span = {"device": MONITOR["device"], "vital": vital, "from": second * SECOND}
                        missing.append(span)
                    span["through"] = second * SECOND
    return {"readings": readings, "missing": missing}


def read(patient, seconds, observations, *, tick=False):
    """Use CW's nanosecond patient clock for every field in the read model."""
    now = _ns(seconds)
    statements = _statements(observations, now)
    monitor = {} if tick else _monitor(observations, now, statements)
    with _lock:
        histories = _versions.get(patient, {}).values()
        entries = deepcopy([view for history in histories if (view := _visible(history, now))])
    entries.sort(key=lambda entry: (entry["care"], entry["charted"], entry["entry"]))
    return {
        "patient": patient,
        "now": now,
        "entries": entries,
        "statements": statements,
        **monitor,
        **deepcopy(_catalog()),
    }


def tree(patient, seconds, observations):
    return _workspace("tree", read(patient, seconds, observations))
