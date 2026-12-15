---
name: verify-sanctum
description: Check the local console against the Rust source census, recording hashes, held-out pilot, WebGL and actual browser controls.
---

Run from the Sanctum directory. The source checkout is read-only. Confirm its revision and clean state with `git -C ~/nightingale --no-optional-locks status -sb` and `git -C ~/nightingale rev-parse HEAD`. Use the local Chromium and the retained Python source files, raw lanes and gp-driver binary. Keep the artifacts and logs here.

1. Run `python3 -B -m unittest -v test_captures test_structure` and `python3 -I -B belief.py --verify`. The latter replays all 512 paths with the archived kernel, verifies the raw data and two ablation rows, and compares against the derived JSON. It needs the original binary at `~/worktrees/ng-gp19-target/release/gp-driver`. Never patch an archive to satisfy a digest.
2. Start `python3 server.py` on loopback, or reuse the instrument if already running at port 8765. Restart after a Python change. Check `/api/live` after the first asynchronous read. GPU and GitHub may be unavailable and must be reported separately.
3. Run `node verify.mjs`. It drives Chromium and saves the 36 settings combinations plus fault, inspector, chart, gym, laptop and phone views. Inspect `evidence/verify.json` for pass, empty errors and warnings, GL status, the source census and image hashes. Review the pixels at native scale. The evidence covers this instrument only.
4. Run `node measure.mjs` then `node measure.mjs --uncapped` without concurrent screenshot work. The files `evidence/vsync.json` and `evidence/uncapped.json` separate animation callback intervals from synchronous submission cost. Report refresh-limited results, p95 and any stalls. Browser callbacks cannot establish physical panel scanout.
5. Recheck the engine revision and status. Label all results synthetic. If any precondition is missing, record that surface as unreachable.
