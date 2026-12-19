# Nightingale Sanctum

A loopback WebGL2 instrument for studying synthetic recordings. Run `python3 -B server.py` here and open [Bedside](http://127.0.0.1:8765/). A fresh installation needs `npm ci`, Node with native TypeScript support (tested on 26), the same local archives and the read-only Nightingale checkout. Nothing builds or runs the Rust engine during playback.

![Bedside in Vigil](screenshots/bedside-vigil.png)

## One encounter

1. At **05:00**, open **Chart** and write a note. Leave care time blank to use the cursor. Select **Stand → Apply**. The recording changes course at 05:05. Watch the measured pressure leave its forecast at **05:12**. Pause at 05:20 and amend the note.
2. **Unveil** opens the three tracks. Compare measured state with the estimate made at 05:00, then compare the recorded choice with the information available when it was made. Open Chart and rewind to 05:05 to recover version 1. Return to 05:00 and try **Wait** to leave a pale trace of the original course.
3. [Differential](http://127.0.0.1:8765/?sight=twin) puts two look-alike beds (`Bed A` and `Bed B`) under the same question. They match at 1 bpm and 2 mmHg resolution at 05:00. Unveil exposes their differences and withheld histories.
4. Visiting **Bench** or using **Unveil** freezes that encounter's chart. **Chart → New encounter** resets in place. Spectator and alternate replays receive no action score. Entries live in server memory until restart.

**C** toggles Chart, **B** changes enamel and **R** recenters the scene. Right arrow advances one second. Shift reduces the step to 100 ms. After Unveil, left arrow steps back and Home returns to 05:00. MAX requests 32×.

## Bench

[Build, Replay and Paired](http://127.0.0.1:8765/?sight=bench) share the branching tape and solver limits. Press **1** for the 30-pool Apparatus, **2** for Phase Space and **3** for Anatomy. Select a vessel for its transfers or a brass plug for the release ticket. Replay the B1 atrium drain through its final accepted sample. The cadence dial demonstrates up to 100 fast ticks per slow evaluation. It changes neither the solver nor its speed.

**Files** opens the encounter as a text tree. Select the copy control for a local read-only command. The Gym also accepts predictions for 12 held-out cases. The live log reads the local checkout, tracker, worktrees, recent pull requests, CPU, memory and the existing Ryzen GPU connection.

## What the glass knows

- GP19 supplies 1 Hz heart rate and mean pressure for two histories and four recorded alternatives. Sit and Tilt end at 05:38. The 100 Hz arterial strip comes from a separate recording, `c273a94e`. It has its own elapsed clock and never supplies chart values.
- Dashed pressure paths extend the pilot's **response features** into a 1 Hz projection. The 64 draws use pressure-fall regressions and whole-curve residuals from nine training histories. The band gives pointwise 5th–95th percentiles. Amber uses whole-mmHg display precision. This projection is unvalidated and fixed at 05:00. The leg estimate uses separate pilot water rollouts.
- The chart uses the clinical workspace's TypeScript entry parsers, roster, vital catalog and encounter-mode `tree.ts`. The read model filters by chart time and by the later of device availability and arrival. The archives provide no separate arrival log, so availability supplies arrival. The monitor statement describes the recording's two channels.
- The 3D anatomy is an illustration. NC 42 provides a separate cardiac strip and NC 110 the breathing and drift trace. Whole-body topology and the smaller 30-pool replay have different scopes.

## Local interfaces

`POST /api/session` creates or re-veils a tab session. Send its `id` as `X-Session`. Give an agent only the returned `reader` as `X-Reader`. The reader has bedside GET access only, even after a reveal. The loopback operator controls replay time and may explicitly request privileged sight. This is a synthetic exercise with no clinical validation or tamper-proof scoring.

| Endpoint | Result |
| --- | --- |
| `GET /api/bedside/novel_03?as_of=305` | Arrived observations, chart, reference waveform and belief. Add `&tick=1` for a slim playback update. |
| `POST /api/bedside/novel_03/chart?as_of=320` | Append a note, vital or amendment. Care time is in nanoseconds. The transport supplies chart time in seconds. |
| `GET /api/bedside/novel_03/tree?as_of=305` | Deterministic path-to-text map of that encounter. No future run header. |
| `POST /api/session/unveil` or `POST /api/session/bench` | Freeze writes and grant operator access to `GET /api/unveil/novel_03`. Re-veiling revokes that access. |

Use `novel_01` for the peer. Append `_sit`, `_tilt` or `_wait` to either key to change the course. Stand has no suffix.

[Verification guide](.agents/skills/verify-sanctum/SKILL.md) · [Evidence and gallery](evidence/report.md) · [Round 3 snapshot](https://github.com/ShanesNotes/nightingale-sanctum/tree/v1-post-gemini-r3)
