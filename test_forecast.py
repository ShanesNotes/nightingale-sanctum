"""Pressure projections are approximate. These tests check inputs, timing and display semantics."""

import math
import statistics
import unittest
from unittest.mock import patch

import belief
import captures
import forecast


class PressureHorizon(unittest.TestCase):
    def test_all_paths_start_at_the_observation_and_share_the_prefix(self):
        for key, (name, action) in captures.BEDSIDE_KEYS.items():
            with self.subTest(key=key):
                result = forecast.project(key)
                paths = result["paths"]
                self.assertEqual(set(result), {"times", "paths", "q05", "median", "q95", "method"})
                self.assertEqual(result["times"], list(range(300, 339 if action in ("sit", "tilt") else 606)))
                self.assertEqual(len(paths), 64)
                self.assertEqual(len(set(map(tuple, paths))), 64)
                current = captures.arrived(captures.bedside_lens(key), 300)["map"][-1]
                for path, wait in zip(paths, forecast.project(name + "_wait")["paths"], strict=True):
                    self.assertEqual(path[0], current)
                    self.assertEqual(path[:5], wait[:5])
                    self.assertEqual(len(path), len(result["times"]))
                    self.assertTrue(all(math.isfinite(v) for v in path))
                for i, column in enumerate(zip(*paths, strict=True)):
                    self.assertEqual(result["q05"][i], sorted(column)[3])
                    self.assertEqual(result["median"][i], statistics.median(column))
                    self.assertEqual(result["q95"][i], sorted(column)[60])

    def test_cold_forecast_uses_only_training_lenses(self):
        forecast.project.cache_clear()
        forecast._templates.cache_clear()
        forecast._inputs.cache_clear()
        with patch.object(captures, "_verify", wraps=captures._verify) as verify:
            for key in captures.BEDSIDE_KEYS:
                forecast.project(key)
        self.assertEqual(len(verify.call_args_list), 4 * 9)
        for call in verify.call_args_list:
            path, files = call.args
            self.assertTrue(path.relative_to(belief.ROOT / "runs").parts[0].startswith("train_"))
            self.assertEqual(set(files), {"catalogue.txt", "spec.txt", "lens.npy"})
        with self.assertRaises(ValueError):
            forecast._pressure({"case_id": "novel_03", "split": "heldout_novel_history"}, "chal")
        with self.assertRaises(KeyError):
            forecast.project("B1")

    def test_departure_on_the_recorded_trace_at_display_precision(self):
        stand = forecast.project("novel_03")
        observed = captures.bedside_lens("novel_03")["map"]
        outside = [
            t
            for t, low, high in zip(stand["times"], stand["q05"], stand["q95"], strict=True)
            if not round(low) <= round(observed[t]) <= round(high)
        ]
        self.assertEqual(outside[0], 312)
        self.assertLess(observed[312], stand["q05"][12])
