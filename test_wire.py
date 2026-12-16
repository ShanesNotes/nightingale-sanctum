"""Loopback HTTP checks against the actual recording readers and file projection."""

import json
import threading
import unittest
from http.client import HTTPConnection
from http.server import ThreadingHTTPServer
from unittest.mock import patch

import captures
import server


class QuietHandler(server.Handler):
    def log_message(self, *args):
        pass


def fields(data):
    if isinstance(data, dict):
        for name, value in data.items():
            yield name
            yield from fields(value)
    elif isinstance(data, list):
        for value in data:
            yield from fields(value)


class Sight(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.http = ThreadingHTTPServer(("127.0.0.1", 0), QuietHandler)
        cls.thread = threading.Thread(target=cls.http.serve_forever, daemon=True)
        cls.thread.start()

    @classmethod
    def tearDownClass(cls):
        cls.http.shutdown()
        cls.http.server_close()
        cls.thread.join()

    def setUp(self):
        self.connection = HTTPConnection(*self.http.server_address, timeout=20)
        self.addCleanup(self.connection.close)
        self.session = self.request("POST", "/api/session")["id"]

    def request(self, method, path, payload=None, *, expected=200, session="", **headers):
        if session:
            headers["X-Session"] = session
        if payload is not None:
            headers["Content-Type"] = "application/json"
        self.connection.request(method, path, None if payload is None else json.dumps(payload), headers)
        response = self.connection.getresponse()
        content = response.read()
        self.assertEqual(response.status, expected, (path, content[:120]))
        return json.loads(content) if response.headers.get_content_type() == "application/json" else None

    def get(self, path, **kw):
        return self.request("GET", path, session=self.session, **kw)

    def post(self, path, payload=None, **kw):
        return self.request("POST", path, payload, session=self.session, **kw)

    def test_veil_is_an_allowlist_on_the_wire(self):
        forbidden = set(captures.WATER) | {
            "pools",
            "state",
            "truth",
            "events",
            "history",
            "end_ns",
            "traffic",
            "sym",
            "flow",
            "source",
            "rev",
            "thermal",
            "peer",
            "phase",
            "closure",
            "routes",
            "filtration",
            "stroke",
            "particles",
        }
        with patch("captures.replay", side_effect=AssertionError("attempted to read State")):
            for key in captures.BEDSIDE_KEYS:
                with self.subTest(key=key):
                    body = self.get(f"/api/bedside/{key}?as_of=305.75")
                    self.assertEqual(set(body), {"as_of", "ended", "observations", "wave", "belief", "chart"})
                    self.assertFalse(forbidden.intersection(fields(body)))
                    self.assertNotIn("novel_", json.dumps(body))
                    self.assertFalse(body["ended"])
                    self.assertEqual(body["observations"]["t"][-1], 305)
                    self.assertEqual(body["wave"]["t"][-1], 305.75)
                    self.assertLessEqual(len(body["wave"]["t"]), 1201)
                    for channel in ("observations", "wave"):
                        self.assertLessEqual(max(body[channel]["arrived"]), body["as_of"])
                        self.assertLessEqual(max(body[channel]["available"]), body["as_of"])
                    belief = body["belief"]
                    self.assertEqual(belief["schema"], "ng.belief/1")
                    self.assertEqual(len(belief["forecast"]["paths"]), 64)
                    self.assertEqual(len(belief["rank"]), 4)
                    self.assertTrue(belief["ambiguous"])
                    self.assertEqual(belief["reserve"]["times"][0], 305)
                    self.assertEqual(belief["reserve"]["median"][0], 0)

    def test_clock_fails_closed_and_tick_remains_causal(self):
        path = "/api/bedside/novel_03_sit?as_of="
        for bad in ("nan", "inf", "-1", "not-a-clock", "", "1&as_of=300"):
            self.get(path + bad, expected=400)
        self.get("/api/bedside/B1?as_of=510", expected=404)
        body = self.request("GET", path + "299.99")
        self.assertIsNone(body["belief"])
        self.assertEqual(body["wave"]["t"][-1], 299.99)
        self.assertEqual(body["chart"]["now"], 299990000000)
        before = self.get(path + "299.9999999999")
        self.assertEqual(before["chart"]["now"], 299999999999)
        self.assertEqual(before["chart"]["readings"][-1]["collected"], 299000000000)
        tick = self.get(path + "307.5&tick=1")
        self.assertNotIn("belief", tick)
        self.assertNotIn("readings", tick["chart"])
        self.assertEqual(tick["observations"]["t"][-1], 307)
        self.assertLessEqual(len(tick["observations"]["t"]), 31)
        self.assertIn("statements", tick["chart"])
        end = self.get(path + "600&tick=1")
        self.assertTrue(end["ended"])
        self.assertEqual(end["as_of"], 338)

    def test_late_readings_do_not_arrive_on_the_wire_early(self):
        lens = {
            "t": [0, 1, 2, 3, 4],
            "hz": 1,
            "available": [0, 5, 2, 3, 4],
            "arrived": [0, 1, 5, 3, 4],
            "hr": [None, 91, 92, 93, 94],
            "map": [None, 81, 82, 83, 84],
        }
        original = captures.bedside_lens
        with patch("captures.bedside_lens", side_effect=lambda k: original(k) if k == "wave" else lens):
            body = self.get("/api/bedside/novel_03?as_of=3")
            self.assertEqual(body["observations"]["t"], [0, 3])
            self.assertEqual(body["observations"]["map"], [None, 83])
            self.assertEqual({r["collected"] for r in body["chart"]["readings"]}, {0, 3000000000})

    def test_unveil_is_explicit_and_revocable_per_session(self):
        state = "/api/unveil/novel_03"
        self.get("/api/replay/novel_03", expected=404)
        self.request("GET", state, expected=403)
        self.request("POST", "/api/session/unveil", expected=403)
        self.post("/api/session/unveil", Origin="https://other.example", expected=403)
        for path in (state, "/api/belief", "/api/index", "/api/live", "/api/tickets", "/api/structure"):
            self.get(path, expected=403)
        for sight in ("unveil", "bench"):
            self.post("/api/session/" + sight)
            replay = self.get(state)
            self.assertEqual(len(replay["pools"]), 30)
            self.assertTrue(replay["traffic"]["value"])
            self.assertEqual(replay["history"], self.get("/api/belief")["cases"]["novel_03"]["history"])
            self.assertNotIn("pools", self.get("/api/bedside/novel_03?as_of=300&tick=1"))
            other = self.request("POST", "/api/session")["id"]
            self.request("GET", state, session=other, expected=403)
            self.post("/api/session/veil")
            self.get(state, expected=403)

    def test_chart_and_files_have_one_cursor(self):
        path = "/api/bedside/novel_03"
        note = {
            "kind": "note",
            "author": "synthetic-nurse",
            "care": 300000000000,
            "content": {"text": "Initial"},
            "writeId": "first",
        }
        self.request("POST", path + "/chart?as_of=301", note, expected=403)
        entry = self.post(path + "/chart?as_of=301", note)["entry"]
        amendment = dict(note, entry=entry["entry"], replaces=1, writeId="next", content={"text": "Later"})
        self.post(path + "/chart?as_of=320", amendment)
        self.post(path + "/chart?as_of=321", dict(amendment, writeId="race"), expected=400)
        self.post(path + "/chart?as_of=321", dict(note, operation="delete"), expected=400)
        file = "entries/note/" + entry["entry"] + ".txt"
        for t, version in [(305, 1), (320, 2)]:
            with self.subTest(t=t):
                tree = self.get(path + f"/tree?as_of={t}")
                self.assertNotIn("Run spec", tree["index.txt"])
                self.assertNotIn("through 00:10:", tree["index.txt"])
                self.assertIn("monitor/statements.txt", tree)
                self.assertIn(f"Version {version} (current)", tree[file])
                self.assertEqual("Later" in tree[file], version == 2)
                tick = self.get(path + f"_wait?as_of={t}&tick=1")
                self.assertEqual(tick["chart"]["entries"][0]["number"], version)
                self.assertEqual("Later" in json.dumps(tick), version == 2)
        other = self.request("POST", "/api/session")["id"]
        self.assertNotIn(file, self.request("GET", path + "/tree?as_of=320", session=other))
        self.assertNotIn(file, self.get("/api/bedside/novel_01/tree?as_of=320"))

    def test_privileged_sight_freezes_chart_even_after_reveiling(self):
        path = "/api/bedside/novel_03/chart?as_of="
        note = {
            "kind": "note",
            "author": "synthetic-nurse",
            "care": None,
            "content": {"text": "At the time"},
            "writeId": "first",
        }
        for sight in ("unveil", "bench"):
            self.session = self.request("POST", "/api/session")["id"]
            self.post(path + "310", note)
            other = dict(note, writeId="other")
            self.post(path + "305", other, expected=400)
            self.post("/api/session/" + sight)
            self.post(path + "320", other, expected=403)
            self.post("/api/session/veil")
            self.assertTrue(self.post("/api/session")["spectator"])
            self.post(path + "300", other, expected=403)
            self.post(path + "321", other, expected=403)
            self.assertEqual(len(self.get("/api/bedside/novel_03?as_of=330")["chart"]["entries"]), 1)

    def test_read_only_agent_shares_notes_without_inheriting_bench(self):
        fresh = self.post("/api/session")
        self.assertEqual(self.session, fresh["id"])
        read = {"X-Reader": fresh["reader"]}
        path = "/api/bedside/novel_03"
        note = {
            "kind": "note",
            "author": "synthetic-nurse",
            "care": None,
            "content": {"text": "Visible"},
            "writeId": "first",
        }
        self.post(path + "/chart?as_of=300", note)
        self.post("/api/session/bench")
        target = path + "/tree?as_of=300"
        self.assertEqual(self.request("GET", target, **read), self.get(target))
        self.request("GET", "/api/unveil/novel_03", expected=403, **read)
        self.request("POST", "/api/session/unveil", expected=403, **read)
        self.request("POST", path + "/chart?as_of=300", note, expected=403, **read)
        self.post("/api/session")
        self.get("/api/unveil/novel_03", expected=403)

    def test_bench_to_bedside_spectator_honesty(self):
        path = "/api/bedside/novel_03"
        note = {
            "kind": "note",
            "author": "synthetic-nurse",
            "care": None,
            "content": {"text": "Before bench"},
            "writeId": "before-bench",
        }
        initial = self.post("/api/session")
        self.assertFalse(initial["spectator"])
        self.post(path + "/chart?as_of=305", note)
        self.post("/api/session/bench")
        returned = self.post("/api/session")
        self.assertEqual(returned["id"], self.session)
        self.assertEqual(returned["reader"], initial["reader"])
        self.assertTrue(returned["spectator"])
        self.get("/api/unveil/novel_03", expected=403)
        self.post(path + "/chart?as_of=310", dict(note, writeId="after-bench"), expected=403)
        self.assertEqual(self.post("/api/session/unveil"), {"sight": "unveil"})
        self.post(path + "/chart?as_of=312", dict(note, writeId="after-unveil"), expected=403)
        replay = self.get("/api/unveil/novel_03")
        self.assertEqual(len(replay["pools"]), 30)
        body = self.get(path + "?as_of=310")
        self.assertEqual(len(body["chart"]["entries"]), 1)

    def test_session_reset_returns_fresh_veiled_editable_session(self):
        path = "/api/bedside/novel_03"
        note = {
            "kind": "note",
            "author": "synthetic-nurse",
            "care": None,
            "content": {"text": "Spoiled encounter"},
            "writeId": "spoiled",
        }
        old = self.post("/api/session")
        self.post(path + "/chart?as_of=305", note)
        self.post("/api/session/bench")
        self.post(path + "/chart?as_of=310", dict(note, writeId="blocked"), expected=403)
        self.get("/api/session/reset", expected=404)
        self.post("/api/session/reset", Origin="https://other.example", expected=403)
        self.request("POST", "/api/session/reset", expected=403, **{"X-Reader": old["reader"]})
        fresh = self.post("/api/session/reset")
        self.assertNotEqual(fresh["id"], old["id"])
        self.assertNotEqual(fresh["reader"], old["reader"])
        self.assertFalse(fresh["spectator"])
        for privileged in (
            "/api/unveil/novel_03",
            "/api/belief",
            "/api/index",
            "/api/live",
            "/api/tickets",
            "/api/structure",
        ):
            self.request("GET", privileged, session=fresh["id"], expected=403)
        clean = self.request("GET", path + "?as_of=310", session=fresh["id"])
        self.assertEqual(clean["chart"]["entries"], [])
        self.assertNotIn("Spoiled encounter", json.dumps(self.request("GET", path + "/tree?as_of=310", session=fresh["id"])))
        self.request("POST", path + "/chart?as_of=305", dict(note, writeId="fresh-write"), session=fresh["id"])
        after = self.request("GET", path + "?as_of=310", session=fresh["id"])
        self.assertEqual(len(after["chart"]["entries"]), 1)
        self.post(path + "/chart?as_of=311", dict(note, writeId="still-blocked"), expected=403)
        anonymous_reset = self.request("POST", "/api/session/reset")
        self.assertNotEqual(anonymous_reset["id"], fresh["id"])
        self.assertFalse(anonymous_reset["spectator"])
        stale_reset = self.request("POST", "/api/session/reset", session="stale-token")
        self.assertNotEqual(stale_reset["id"], anonymous_reset["id"])
        self.assertFalse(stale_reset["spectator"])
