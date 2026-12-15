# Nightingale Sanctum

A local WebGL2 instrument for synthetic research recordings. Run `python3 server.py` here, then open [127.0.0.1:8765](http://127.0.0.1:8765/). Dependencies are already installed. A fresh installation needs `npm ci` and the same local archive and checkout. The host reads the original data on first load. It binds only to loopback. It never starts or writes to the Rust engine.

## First flight

1. Begin in **Bedside → Anatomy**. At 300 s, mark the baseline and choose **Apply stand**. Compare the right atrium and leg veins as the command takes effect at 305 s. Click a leader label for the last accepted edge. Scrub the tape or recall your mark and try **Wait**. The stand and wait recordings share their prefix.
2. Press **1** for glass vessels. Click any vessel to inspect the signed water transfers or a brass plug to find its release ticket. **B1 Fault → Replay jump** steps through four recorded samples ending in a solver refusal. The last available observation has its own timestamp.
3. Press **2** for a cardiac phase portrait. **Salt + breath** draws a separate whole-body probe. **Cₜ · 64** compares the recorded branch with a projection of water changes across 64 model rollouts. Drag to turn, wheel to zoom and press **R** to center.
4. In **Twin Mask**, the two histories initially display 61 bpm and 100 mmHg at 1 bpm and 2 mmHg precision. Apply a maneuver and switch **Unveil State** on. **Compare** shows withheld posture histories and the full-run teacher debrief. Use **Agent gym** to estimate a three-beat pressure fall or score your own agent on all 12 held-out cases. The inputs exclude debrief fields. Scoring runs locally, with no security boundary between the UI and its in-memory evidence.
5. In **Forge**, select Systems or Sites to rotate the two source graphs. The metal keys open searchable lists and the ticket graph. The hardware display opens the live log. The knob demonstrates the schedule at 1–100 fast ticks per slow evaluation. It does not alter solver behavior or measure a speedup.

**L** switches terminology, **B** switches enamel, and **3** returns to anatomy. The tape expands the challenge window, and left/right arrows advance one second. Shift reduces the step to 100 ms. MAX requests 32×. A mark stores the replay location in local storage. Chart notes and gym scores last only for the page session.

## Reading the evidence

| Surface | Source and interpretation |
|---|---|
| Patient and tape | GP19 `novel_03` and `novel_01`, recorded state edges and 1 Hz observations. Wait, stand, tilt and sit select precomputed alternatives. Sit and tilt end at 338 s. |
| Scope and chart | The separate 100 Hz arterial strip comes from `c273a94e`. The 1 Hz chart comes from `307caf19`. Both stop at 600 s on their own elapsed clocks. Availability is recorded. Arrival equals availability here because there is no independent arrival log. Notes use the highest version charted by the cursor time. |
| Approximate model | `belief.py` reads dataset, trained weights and report identities. The pressure summary uses the direct prediction. The water paths use row 4 with memory zeroed and a five-second control pre-step. The two are different estimators. The two-step-cap pressure floor averages 0.37235 mmHg, with case-specific values in the debrief. |
| Phase | NC 42 provides the independent 50-second cardiac strip, offset to show 10 s at the opening clock. NC 110 provides the separate breathing and drift trace. The Cₜ water view places the actual trajectories around their timewise median. Only elapsed time, measured or derived channels, and recorded phase determine these curves. |
| Anatomy and apparatus | Authored spatial illustrations. The shadings and water levels encode captured values on per-channel scales. 30 slice water pools and 35 signed channels differ from the whole-body topology. Pipe streaks encode relative signed rate. The closed-balance check uses the compensated source values. |
| Whole body | The source reader cross-checks Rust test expectations and the atlas at load time. 13 systems, 38 arrows, 43 sites, 38 sites with pools, 1,254 pools and 48 network edges. The 138 ticketed holds and one retained row are separate from held arrow fields. |
| Local build | The server reads tracker files, `tools/frontier --in-flight`, worktrees, recent PRs, CPU and memory. It queries the existing Ryzen SSH alias for GPU telemetry. A failed read is unavailable. Refresh the page for a fresh topology and ticket inventory. |

The evidence is synthetic. No clinical decision, patient equivalence, external physiological validation or independent model advantage follows from this exercise. The model is approximate, with directional claims only. The matched pair differs at full precision. The app's agent exercise is a product study outside the engine.

See [verification instructions](.agents/skills/verify-sanctum/SKILL.md), [verification report and gallery](evidence/report.md) and [screenshots](screenshots/).
