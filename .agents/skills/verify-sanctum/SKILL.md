---
name: verify-sanctum
description: Verify Sanctum replay, veiled wire data, clinical chart and files, Bench instruments, browser layout, WebGL and frame timings.
---

Work in the Sanctum directory. Keep the engine checkout read-only. Use the installed Chromium, Node with TypeScript support, retained archives and gp-driver. Prefix each heavy check with `~/lanes/heavy.sh` when present.

1. Record `git --no-optional-locks -C ~/nightingale status -sb` and `git -C ~/nightingale rev-parse HEAD`. Run `python3 -B -m unittest -v test_captures test_structure test_chart test_wire test_forecast`. Require all tests to pass against the real source census, recordings, workspace entry parsers and text projection.
2. Run `python3 -I -B belief.py --verify`. Require the original binary at `~/worktrees/ng-gp19-target/release/gp-driver` to reproduce the 512 paths and verify both ablations. Preserve every archive byte, including on a digest failure.
3. Start `python3 -B server.py` on loopback or reuse port 8765. Restart after Python changes. Use a separate Bench session to check the live log once asynchronous reads finish. Report GPU and GitHub reachability individually. Keep session and reader keys out of evidence.
4. Run `node verify.mjs` and `node word-count.mjs`. Require a pass with empty errors and warnings, GL status zero, positive draw counts and matching PNG hashes in `evidence/verify.json`. Confirm both 1440 × 900 budgets in `evidence/word-count.json` include the header and canvas labels. Inspect both finishes for Bedside, Chart, departure, debrief, Twin Mask and Bench at native size. Check the 05:20 amendment disappears at 05:05, including in the agent tree.
5. Run `node measure.mjs` and then `node measure.mjs --uncapped` with no concurrent screenshot work. Inspect `evidence/vsync.json` and `evidence/uncapped.json`. Report fps, synchronous submission p95, callback interval p95 and stalls over 20 ms separately. Browser callbacks cannot establish physical panel scanout.
6. Recheck the engine revision and status. Save the logs, screenshot hashes and synthetic scope in `evidence/`. Mark any surface missing a precondition as verified-unreachable.
