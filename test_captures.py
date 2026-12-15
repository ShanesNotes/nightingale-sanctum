"""Integration checks against the Beelink recordings, including source identity and timing."""

import csv
import json
import math
import struct
import unittest
from bisect import bisect_right
from pathlib import Path

import captures


class Recordings(unittest.TestCase):
    def test_incident_stops_at_last_accepted_step(self):
        run = captures.replay("B1")
        self.assertEqual(run["fault"]["kind"], "NoAdmissibleStep")
        self.assertEqual(run["fault"]["revision"], run["rev"][-1])
        self.assertEqual(run["t"][-1], run["fault"]["t"])
        self.assertEqual(run["rev"][-1], 108379)
        self.assertEqual(
            run["events"][-2:],
            [{"t": 480, "trunk": -0.2, "legs": "horizontal"}, {"t": 510, "trunk": 1, "legs": "standing"}],
        )
        self.assertEqual(run["t"][-4:], [509.726377302, 510.863969501, 511.863411516, 512.124830593])
        self.assertEqual([round(x, 6) for x in run["ra"][-4:]], [50.242714, 26.441514, 4.752711, 0.000887])
        self.assertEqual(run["observations"]["available"][-1], 512)
        self.assertEqual(run["hr"][-1], run["hr"][-2])

    def test_conservation_in_projected_channels(self):
        run = captures.replay("novel_03")
        self.assertEqual((len(run["pools"]), len(run["flow"])), (30, 35))
        self.assertTrue({"Water", "Charge", "Energy"} <= run["closure"].keys())
        self.assertLessEqual(max(run["closure"].values()), 1)
        for pool in run["pools"]:
            channels = [
                (1 if b == pool else -1, run["flow"][route])
                for route in run["routes"]
                for a, b in [route.split(">")]
                if pool in (a, b)
            ]
            for i in range(1, len(run["t"])):
                duration = run["t"][i] - run["t"][i - 1]
                net = math.fsum(sign * flow[i] for sign, flow in channels)
                measured = run[pool][i] - run[pool][i - 1]
                # Display rates are rounded to eight decimals in mL/s.
                self.assertAlmostEqual(net * duration, measured, delta=1e-7, msg=f"{pool} at edge {i}")

    def test_actual_pilot_branches_and_hidden_histories(self):
        paired = []
        for key, count in [("novel_03", 63818), ("novel_01", 64530)]:
            active, wait = captures.replay(key), captures.replay(key + "_wait")
            self.assertEqual(active["shared"]["steps"], count)
            self.assertEqual(active["shared"]["seal"], wait["shared"]["seal"])
            self.assertEqual(active["at"], 305)
            self.assertEqual(active["hr"][:2], [None, None])
            for action in (active, captures.replay(key + "_sit"), captures.replay(key + "_tilt")):
                self.assertEqual(action["shared"], active["shared"])
                for field in ("t", "rev", "ra", "inter", "map", "leg", "sym"):
                    prefix = bisect_right(action["t"], action["shared"]["until"])
                    self.assertEqual(action[field][:prefix], wait[field][:prefix])
                self.assertNotEqual(action["leg"][prefix:], wait["leg"][prefix:])
            obs = active["observations"]
            self.assertEqual(obs["t"], obs["available"])
            self.assertEqual(obs["hr"][0], None)
            self.assertEqual((round(obs["hr"][300]), round(obs["map"][300] / 2) * 2), (61, 100))
            paired.append(active)
        a, b = paired
        self.assertNotEqual(
            a["inter"][bisect_right(a["t"], 300) - 1], b["inter"][bisect_right(b["t"], 300) - 1]
        )
        self.assertNotEqual(a["observations"]["map"][310], b["observations"]["map"][310])

    def test_legacy_lens_and_arterial_strip_are_distinct(self):
        wave, chart = captures.replay("wave"), captures.replay("chart")
        self.assertEqual((wave["hz"], len(wave["t"])), (100, 60001))
        self.assertEqual((chart["hz"], len(chart["t"])), (1, 601))
        self.assertNotEqual(wave["source"]["packet"], chart["source"]["packet"])
        self.assertIsNone(chart["map"][0])
        for run, pressure in [(wave, "abp"), (chart, "map")]:
            raw = (Path(run["source"]["dir"]) / "lens.npy").read_bytes()
            offset = 10 + struct.unpack_from("<H", raw, 8)[0]
            count = 0
            for channel, stamp, arrival, tag, sample, _ in struct.iter_unpack("<4Q2d", raw[offset:]):
                if channel == 1:
                    self.assertEqual((stamp - captures.ANCHOR) / 1e9, run["t"][count])
                    self.assertEqual((arrival - captures.ANCHOR) / 1e9, run["available"][count])
                    self.assertEqual(sample if tag == 0 else None, run[pressure][count])
                    count += 1
            self.assertEqual(count, len(run["t"]))

    def test_sympathetic_sample_clock(self):
        run = captures.replay("novel_03")
        traffic = run["traffic"]
        snapshot = json.loads((captures.PILOT / "dataset.json").read_bytes())
        case = next(c for c in snapshot["cases"] if c["case_id"] == "novel_03")
        i = bisect_right(traffic["t"], 300) - 1
        self.assertEqual(traffic["value"][i], case["s_targets"]["sympathetic_traffic"])
        self.assertLessEqual(traffic["t"][i], 300)
        self.assertGreater(traffic["t"][i + 1], 300)

    def test_phase_sources(self):
        loop, drift = captures.replay("loop"), captures.replay("drift")
        self.assertEqual(len(loop["t"]), 11624)
        self.assertEqual(len(drift["t"]), 12001)
        self.assertNotEqual(drift["source"]["commit"], loop["source"]["commit"])
        with (captures.LOOP / "trace.tsv").open() as stream:
            for i, row in enumerate(csv.DictReader(stream, delimiter="\t")):
                self.assertEqual(float(row["amount/left ventricle/Lumen/Water"]), loop["lv"][i])
                self.assertEqual(float(row["algebraic/CV/blood pressure/left ventricle"]), loop["lvp"][i])
        with (captures.DRIFT / "body-tidal.tsv").open() as stream:
            stamps = dict(zip(drift["t"], range(len(drift["t"]))))
            for row in csv.DictReader(stream, delimiter="\t"):
                at = int(row["t_ns"]) / 1e9
                if at in stamps:
                    i = stamps.pop(at)
                    for k in ("sodium", "chloride", "phase"):
                        self.assertEqual(float(row[k]), drift[k][i])
            self.assertFalse(stamps)

    def test_index_and_remaining_audits(self):
        self.assertEqual(len(captures.index()), 17)
        json.dumps(captures.index(), allow_nan=False)
        with self.assertRaises(KeyError):
            captures.replay("../specs")
        for key in ("D0", "D1", "C1", "C3"):
            run = captures.replay(key)
            self.assertEqual(run["t"][-1], captures.index()[key]["end"])
            self.assertEqual(run["observations"]["t"][-1], int(run["end"]))
            json.dumps(run, allow_nan=False)


if __name__ == "__main__":
    unittest.main()
