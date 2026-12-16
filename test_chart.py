"""Synthetic encounter checks against clinical-workspace's own entry parser and file projection."""

import unittest
from concurrent.futures import ThreadPoolExecutor
from uuid import uuid4

import captures
import chart

NS = chart.SECOND


def note(**changes):
    return {
        "writeId": str(uuid4()),
        "author": "synthetic-nurse",
        "kind": "note",
        "content": {"text": "Standing\nSecond line | test"},
        "care": None,
        **changes,
    }


def vital(value="6.10e1", name="HR", **changes):
    return note(kind="vital", content={"vital": name, "value": value}, **changes)


class Chart(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.obs = captures._observations("novel_03")

    def setUp(self):
        self.patient = str(uuid4())

    def take(self, t, payload):
        return chart.write(self.patient, t, payload)["entry"]

    def test_rewind_cannot_count_or_read_a_future_amendment(self):
        initial = note(care=295 * NS)
        first = self.take(300, initial)
        change = note(
            entry=first["entry"],
            replaces=1,
            care=299 * NS,
            author="synthetic-physician",
            content={"text": "Correction"},
        )
        latest = self.take(320, change)
        self.assertEqual(latest["number"], 2)
        self.assertEqual(latest["earlier"][0]["content"], initial["content"])
        self.assertEqual(chart.read(self.patient, 299.999999999, self.obs)["entries"], [])
        self.assertEqual(chart.read(self.patient, 305, self.obs)["entries"], [first])
        self.assertEqual(chart.read(self.patient, 319.999999999, self.obs, tick=True)["entries"], [first])
        self.assertEqual(chart.read(self.patient, 320, self.obs)["entries"], [latest])
        self.assertEqual(self.take(305, initial), first)
        with self.assertRaises(ValueError):
            self.take(305, change)
        with self.assertRaises(ValueError):
            self.take(305, note(entry=first["entry"], replaces=2))
        self.assertEqual(chart.read("other-patient", 320, self.obs)["entries"], [])
        path = "entries/note/" + first["entry"] + ".txt"
        before = chart.tree(self.patient, 305, self.obs)
        after = chart.tree(self.patient, 320, self.obs)
        self.assertEqual(before, chart.tree(self.patient, 305, self.obs))
        self.assertEqual(list(before), sorted(before))
        self.assertIn("Run start: 00:00:00 | Now: 00:05:05\n", before["index.txt"])
        self.assertNotRegex(before["index.txt"], "Anchor:|Run spec:|00:05:20|v1/2")
        self.assertNotIn("Correction", before[path])
        self.assertEqual(
            before[path],
            f"Entry: {first['entry']} | Kind: note | Patient: {self.patient} | Versions: 1\n"
            "Provenance: clinician chart entry\n\n"
            "Version 1 (current) | Synthetic Nurse A | synthetic-nurse | nurse\n"
            "Care: 00:04:55 | Charted: 00:05:00 (late by 5 s)\n"
            "Note text:\n| Standing\n| Second line | test\n",
        )
        self.assertIn("Version 2 (current) | Synthetic Physician B", after[path])
        self.assertIn("Version 1 | Synthetic Nurse A", after[path])
        self.assertIn("2 versions | latest by Synthetic Physician B at 00:05:20", after["index.txt"])

    def test_vital_fields_idempotence_and_stale_writes(self):
        request = vital()
        first = self.take(300, request)
        self.assertEqual(first["content"], {"vital": "HR", "value": 61})
        self.assertEqual(self.take(301, request), first)
        with self.assertRaisesRegex(ValueError, "Write id"):
            self.take(301, vital("62", writeId=request["writeId"]))
        amend = {"entry": first["entry"], "replaces": 1}
        with self.assertRaisesRegex(ValueError, "fixed field"):
            self.take(301, vital("100", "ABP mean", **amend))
        with self.assertRaisesRegex(ValueError, "kind differs"):
            self.take(301, note(**amend))
        second = self.take(302, vital("62", **amend))
        with self.assertRaisesRegex(ValueError, "current version"):
            self.take(303, vital("63", **amend))
        second["earlier"][0]["content"]["value"] = -1
        files = chart.tree(self.patient, 305, self.obs)
        content = files[f"entries/vital/{first['entry']}.txt"]
        self.assertIn("Vital: HR (Heart rate (/min))\nValue: 62\n", content)
        self.assertIn("Value: 61\n", content)

    def test_invalid_content_and_overwrites_are_refused(self):
        for payload in (
            note(content={"text": " \t\n"}),
            note(content={"text": "a" * 10001}),
            note(content={"text": "a\x00b"}),
            note(content={"text": "a", "kind": "extra"}),
            note(author="guest"),
            note(patient="other"),
            note(care=301 * NS),
            note(operation="delete"),
            note(charted=0),
            note(entry="overwrite"),
            vital("NaN"),
            vital("1e309"),
            vital(61),
            vital("62", "unlisted"),
        ):
            with self.subTest(write=payload["writeId"]), self.assertRaises(ValueError):
                self.take(300, payload)
        self.assertEqual(chart.read(self.patient, 300, self.obs)["entries"], [])

    def test_late_and_not_yet_available_monitor_messages(self):
        obs = {
            "t": [0, 1, 2, 3],
            "available": [0, 1, 3, 3],
            "arrived": [1, 4, 2, 3],
            "hr": [None, 90, 80, 70],
            "map": [None, 140, 130, 120],
        }
        self.assertEqual(chart.read(self.patient, 0.9, obs)["statements"], [])
        self.assertEqual(
            chart.tree(self.patient, 0.9, obs)["monitor/statements.txt"], "Channel statements (0)\nNone.\n"
        )
        view = chart.read(self.patient, 2, obs)
        self.assertEqual(len(view["statements"]), 1)
        self.assertEqual(
            [r["value"] for r in view["readings"]], [{"kind": "absent", "reason": "not collected"}]
        )
        self.assertEqual(
            [(m["vital"], m["from"], m["through"]) for m in view["missing"]],
            [("HR", 0, NS), ("ABP mean", NS, NS)],
        )
        self.assertEqual(
            [r["collected"] for r in chart.read(self.patient, 3, obs)["readings"]],
            [0, 2 * NS, 2 * NS, 3 * NS, 3 * NS],
        )
        files = chart.tree(self.patient, 4, obs)
        self.assertIn("00:00:01 | 90 | = | 00:00:04 (late by 3 s)", files["monitor/HR/00-00.txt"])
        self.assertIn("00:00:02 | 130 | 00:00:03 | 00:00:02 (on time)", files["monitor/ABP-mean/00-00.txt"])
        self.assertIn("Channel statements (1)\n", files["monitor/statements.txt"])
        self.assertIn("1 late reading", files["index.txt"])
        self.assertNotIn("monitor/SpO2/00-00.txt", files)

    def test_simultaneous_amendments_accept_only_one_successor(self):
        entry = self.take(10, note())["entry"]
        with ThreadPoolExecutor(max_workers=2) as pool:
            futures = [pool.submit(self.take, 11, note(entry=entry, replaces=1)) for _ in range(2)]
            self.assertCountEqual([type(f.exception()) for f in futures], [type(None), ValueError])
        self.assertEqual(chart.read(self.patient, 11, self.obs)["entries"][0]["versions"], 2)


if __name__ == "__main__":
    unittest.main()
