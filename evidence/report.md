# Sanctum · Bedside and Bench

All cases are synthetic. The instrument ran locally against engine input `4657e56bb0fd940f35bd6bedc808cf27939385cf`. The [checkout](checkout.txt) stayed clean on main. The [live check](live.json) reached Git, the local tracker, GitHub, the host and the Ryzen GPU. The original instrument is preserved at [v1-post-gemini-r3](https://github.com/ShanesNotes/nightingale-sanctum/tree/v1-post-gemini-r3).

## See one decision

| At the glass | Vigil | Bone |
| --- | --- | --- |
| Paused at 05:00 | [Bedside](../screenshots/bedside-vigil.png) | [Bedside](../screenshots/bedside-bone.png) |
| A note and a vital alongside both traces | [Chart](../screenshots/chart-vigil.png) | [Chart](../screenshots/chart-bone.png) |
| Measured pressure outside the band at 05:12 | [Departure](../screenshots/departure-vigil.png) | [Departure](../screenshots/departure-bone.png) |
| State, estimate and original choice at 05:20 | [Debrief](../screenshots/debrief-vigil.png) | [Debrief](../screenshots/debrief-bone.png) |
| Two similar histories | [Twin Mask](../screenshots/twin-vigil.png) | [Twin Mask](../screenshots/twin-bone.png) |
| Histories and differences revealed | [Compare](../screenshots/comparison-vigil.png) | [Compare](../screenshots/comparison-bone.png) |
| Build with 30 pools and 138 holds | [Apparatus](../screenshots/bench-forge-1-vigil.png) | [Apparatus](../screenshots/bench-forge-1-bone.png) |
| Replay the phase portrait | [Phase](../screenshots/bench-study-2-vigil.png) | [Phase](../screenshots/bench-study-2-bone.png) |

[Amend at 05:20](../screenshots/amended.png) · [Rewind to 05:05](../screenshots/rewound.png) · [Read the agent file](../screenshots/agent-note.png) · [Try Wait against the Stand ghost](../screenshots/ghost.png) · [B1 refusal](../screenshots/fault.png) · [Agent Gym](../screenshots/agent-gym.png) · [Laptop](../screenshots/laptop.png) · [Phone](../screenshots/mobile.png)

## What passed

The [verification guide](../.agents/skills/verify-sanctum/SKILL.md) gives the commands. The heavy runner wrapped each test, pilot and browser job.

- [30 Python tests](data.log) passed. The veiled endpoint served eight histories and courses with the State reader disabled. HTTP checks covered late messages, sub-nanosecond boundaries, read-only agent access, invalid amendments, backdated writes, permanent write freeze and honest spectator state across Bench-to-Bedside transitions, and fresh veiled in-place resets via `POST /api/session/reset`.
- The [archived pilot](belief.log) reproduced 512 paths, two ablations, 12 rankings and 36 messages. Its water paths inform the leg estimate. The pressure horizon is an unvalidated projection from response draws and nine training histories. It uses no held-out future measurements. The separate 100 Hz strip supplies no values to this forecast.
- [Chromium 159.0.8154.58](verify.json) ran through the console on AMD Radeon Graphics via ANGLE. It inspected 67 bedside responses, compared agent text against the glass encounter, exercised 18 Bench settings, and captured 50 images. Console errors, warnings, page errors and WebGL errors were all zero. Permanent regression gates verified 3D safe-corridor centering and zero chrome overlap across 21 Bedside, Twin Mask and Bench configurations (`maxDx = 0 px`, `maxDy = 0 px`, `0 px` overlap with `.selector`, `.twin-shutter` and `#upper`), file-browser row aspect across all four opens (`width >= 300.83 px`, `height <= 47.38 px`), Twin Mask's `Mask B · MAP` forecast plot, honest unveiled Bench-to-Bedside spectator review, in-place `New encounter` reset, and cursor stability during delayed Unveil.
- At 1440 × 900 the [original reading](https://github.com/ShanesNotes/nightingale-sanctum/blob/v1-post-gemini-r3/evidence/word-count.json) was 131 words and 41 controls. [Both finishes](word-count.json) now have 32 visible text words, eight canvas labels and 12 controls, header included. The original count did not include canvas labels.

## Frame timing

Each run sampled 11 playing configurations at 1440 × 900. Values below give the worst p95 across configurations. Submission measures synchronous work in the draw callback. Callback interval includes the browser's scheduling and refresh cadence.

| Chromium mode | Samples | Lowest callback rate | Submission p95 | Interval p95 | Intervals over 20 ms |
| --- | ---: | ---: | ---: | ---: | ---: |
| [Refresh limited](vsync.json) | 1,255 | 60.00 fps | 4.0 ms | 16.8 ms | 0 |
| [Uncapped](uncapped.json) | 10,912 | 151.22/s | 6.4 ms | 14.2 ms | 11 |

The refresh-limited Bedside and Chart submission p95 were both 1.7 ms. All 11 views met the 16.6 ms submission and uncapped interval p95 targets. Uncapped Bedside (max 15.3 ms), Chart (max 13.5 ms, down from 40.2 ms) and Debrief (max 17.0 ms) recorded zero intervals over 20 ms; the longest uncapped interval was 53.5 ms in Bench phase space under concurrent host build load. These headless measurements establish browser timing only. Physical panel scanout and clinical performance were outside the test.

## Reproduction boundary

The operator chooses the replay clock. Sessions live in memory and the operator can request Bench or Unveil explicitly. An agent reader cannot promote itself, write to the chart or fetch privileged data with its read key. Replaying a different course leaves the original record frozen and the alternate decision unscored. No remote identity service, live solver session or clinical validation is implied.

Run `sha256sum -c evidence/SHA256SUMS` from the repository root to check the saved build and evidence before repeating the run. Fresh renders and live readings produce new hashes.
