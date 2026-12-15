"""Checks for the checkout at 4657e56, including deliberate source mismatches."""

import graphlib
import unittest
from collections import Counter
from concurrent.futures import ThreadPoolExecutor

import structure


class Topology(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.body = structure.structure()
        cls.issues = {x["id"]: x for x in structure.tickets()}

    def test_hold_declarations_and_compiled_coverage(self):
        holds = self.body["holds"]
        kept = self.body["kept"]
        self.assertEqual(len(holds), 138)
        self.assertEqual(Counter(h["kind"] for h in holds), {"route": 80, "pool": 58})
        self.assertEqual([(k["species"], k["ticket"]) for k in kept], [("CellAnion", None)])
        self.assertEqual(self.body["heldPools"], 318)
        self.assertEqual(sum(s["holds"] for s in self.body["systems"]), 138)
        known = {s["id"] for s in self.body["systems"]}
        for hold in holds:
            self.assertIn(f"body {hold['ticket']:02}", self.issues)
            self.assertIn(hold["owner"], known)
            self.assertIn(hold["card"], known)
            self.assertTrue(hold["sites"])
        self.assertEqual([h["owner"] for h in holds if h["id"] == 25], ["FL"])

    def test_assembly_census(self):
        systems = self.body["systems"]
        self.assertEqual(len(systems), 13)
        self.assertEqual(sum(bool(s["crate"]) for s in systems), 9)
        self.assertEqual({s["id"] for s in systems if s["slice"]}, {"CV", "NS", "RN", "FL"})
        self.assertEqual(len(self.body["sites"]), 43)
        self.assertEqual(len(self.body["stores"]), 38)
        self.assertEqual(self.body["pools"], 1254)
        self.assertEqual(len(self.body["substrates"]), 10)
        self.assertEqual(sum(a["valve"] for a in self.body["networks"]), 5)
        self.assertEqual(
            Counter(edge["network"] for edge in self.body["networks"]),
            {"Vascular": 30, "Lymph": 11, "Urinary": 3, "Gut": 1, "Reclaim": 2, "Airway": 1},
        )
        atrium = next(s for s in self.body["sites"] if s["id"] == "right_atrium")
        self.assertEqual((atrium["parent"], atrium["enclosure"]), ("heart", "pleura"))
        self.assertIn("Water", atrium["spaces"]["Lumen"])

    def test_catalog_census(self):
        arrows = self.body["arrows"]
        self.assertEqual(
            Counter(a["status"] for a in arrows), {"held": 18, "mixed": 6, "wired": 8, "relation": 6}
        )
        self.assertEqual(sum(len(a["held"]) for a in arrows), 32)
        self.assertEqual([a["id"] for a in arrows if a["slice"] == "live"], [77, 80, 97])
        self.assertEqual([a["id"] for a in arrows if a["slice"] == "unresolved"], [111])
        for arrow in arrows:
            for field in arrow["wired"]:
                self.assertIn(f"body {field['ticket']:02}", self.issues)

    def test_guard_against_fictitious_connections(self):
        src = {k: (structure.ROOT / path).read_text() for k, path in structure.SOURCES.items()}
        src["atlas"] = src["atlas"].replace('CV -- "baroreceptor afferents"', 'GI -- "baroreceptor afferents"')
        with self.assertRaisesRegex(ValueError, "catalog/atlas arrow 77"):
            structure._arrows(src, {s["rust"]: s["id"] for s in self.body["systems"]})
        src["table"] = src["table"].replace("Ticket(13, GI)", "Ticket(17, GI)", 1)
        with self.assertRaisesRegex(ValueError, "hold identities"):
            structure._holds(src, {s["id"]: s for s in self.body["sites"]})

    def test_simultaneous_tabs_share_the_tracker_safely(self):
        with ThreadPoolExecutor(max_workers=4) as pool:
            jobs = [pool.submit(structure.tickets) for _ in range(6)]
            for job in jobs:
                self.assertEqual([t["id"] for t in job.result()], list(self.issues))

    def test_ticket_dependencies_and_overlay(self):
        dag = graphlib.TopologicalSorter({k: t["deps"] for k, t in self.issues.items()})
        self.assertEqual(len(self.issues), 229)
        self.assertEqual(set(dag.static_order()), self.issues.keys())
        self.assertEqual(sum(len(t["deps"]) for t in self.issues.values()), 240)
        deps = self.issues["generative-physiology 04"]["deps"]
        self.assertEqual([x for x in deps if self.issues[x]["status"] != "resolved"], ["native-contract 112"])
        self.assertEqual(self.issues["generative-physiology 19"]["status"], "resolved")
        self.assertEqual(self.issues["native-contract 112"]["group"], "frontier")
        self.assertIn("Parked", self.issues["native-contract 112"]["freeze"])
        self.assertEqual(
            {k for k, t in self.issues.items() if t["unparsed"]}, {"body 31", "native-contract 26"}
        )


if __name__ == "__main__":
    unittest.main()
