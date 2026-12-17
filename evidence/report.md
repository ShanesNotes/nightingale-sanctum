# Sanctum · Anatomical tomogram

[Eight views](anatomy-plate.png) · [Head](anatomy-head.png) · [Normal and NC 112](anatomy-thorax.png) · [Abdomen](anatomy-abdomen.png) · [Legs](anatomy-legs.png) · [Bedside](../screenshots/bedside-bone.png) · [Debrief](../screenshots/debrief-bone.png) · [Twin comparison](../screenshots/comparison-vigil.png) · [Bench study](../screenshots/bench-study-3-bone.png) · [Bench twins](../screenshots/bench-twin-3-bone.png) · [Fault in the body](../screenshots/fault-anatomy.png)

This is a synthetic spatial key to the recordings. The 1.76 m reference figure follows the supplied eight-head landmarks, with 176 mm per unit and the patient's left at +X. The [engine graph](https://github.com/ShanesNotes/nightingale/blob/4657e56bb0fd940f35bd6bedc808cf27939385cf/crates/ng-validate/src/body/anatomy.rs) determines connectivity. The shapes, terminal branches and motion phases are illustrations. No scan, clinical accuracy study or new solver measurement underlies them.

## In-harness arena

The artifact was a drop-in 3D renderer for `anatomy()` with the existing twelve leaders. Both parallel Codex runners received the same graph, design, baseline, task and Playwright loupe. Each built, inspected and refined its own complete module. Both finished. A fresh read-only Codex judge ran after both submissions. Judging was intra-harness as requested, with no cross-vendor check. The rubric stayed private from the runners. The parent read both modules in full and inspected the eight-view and four macro plates of each before comparing judgments.

| Criterion, 0–5 each | Parent A | Parent B | Judge A | Judge B |
| --- | ---: | ---: | ---: | ---: |
| ICRP 89 scale, landmarks, profile and extremities | 4 | 4.5 | 4 | 4 |
| Branch continuity, normal direction and myocardial roots | 4.5 | 3.5 | 4 | 3 |
| Grazing glass contours and tubular contrast at crossings | 3.5 | 4 | 4 | 4 |
| Engine routes, signal response and veiled restraint | 4 | 4.5 | 3 | 3 |
| Startup, submission cost and batches | 4 | 4.5 | 4 | 5 |
| Ease of extending geometry without changing the API | 4 | 4.5 | 5 | 4 |
| **Initial totals** | **24** | **25.5** | **24** | **23** |

| Submitted build | Build ms | Median draw ms | With readback ms | Calls | GL | Vertices | Triangles | Head / chest / calf depth | Veiled chamber mean / 255 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- | ---: |
| A · implicit Surface Nets | 58.0 | 0.3 | 1.3 | 3 | 0 | 61,240 | 119,540 | 1.226 / 1.346 / 0.709 | 54.565 |
| B · harmonic sections and saddles | 52.8 | 0.3 | 1.4 | 4 | 0 | 48,326 | 93,600 | 1.205 / 1.272 / 0.710 | 63.736 |
| [Final](anatomy.json) | 49.3 | 0.2 | 1.4 | 3 | 0 | 59,470 | 115,152 | 1.217 / 1.346 / 0.708 | 56.372 |

Both original submissions passed the four initial checks. Both had symmetric lateral bounds, no invalid normals or open skin edges, no white crossings, no solid kept teal while veiled and repeatable pixels. A spanned −5.006 to +4.999 in Y and B spanned −5 to +5. A separate nine-load test gave A a 45.4 ms median (42.6–62.0) and B 44.6 ms (40.2–55.3). The same fresh-page test on the final module took 48.7, 47.3, 51.9, 43.4, 46.3, 46.4, 47.6, 50.6 and 41.4 ms (median 47.3). The range depends on the host and its load.

**Why A won.** My initial choice was B for its fingers, renal detail, contrast and startup headroom. The judge preferred A's shared implicit extractor, continuous gluteal and shoulder contours, visible valve planes and earlier exclusion of hidden state. I reproduced two edges with four incident faces in B's heart, six inward mirrored organ or fascia surfaces and reads of hidden values before B discarded them. Pixel equality alone missed the reads. A's skin and heart were each a single closed component. This resolved the disagreement in favor of A.

- **Kept from A** — One C² compact blend with analytic gradients and local sampling for the skin and canted myocardial wall. One batched atlas uses transported tube frames. Independent uniforms share the three immutable geometries. The masked path discards hidden channels before reading them.
- **Adapted from B** — Five toe rays and tapered fingers, renal cortical vessels, portal and cerebral tributaries, reveal-dependent bone and ice, darker vessel walls with a longitudinal glint, venous expansion, antialiased terminal branches and calf-to-ankle attenuation.
- **Left out of B** — The second skin representation added a pinched neck and hip shelf. The separate heart extractor and mirrored beds had the topology defects above. The more opaque heart obscured valves. The late veil check allowed privileged reads.
- **Replaced from A** — Coarse fingers, three toe shapes, uniform-calibre vessels, a permanently ice-colored shell and a coronary return ending in the left atrium. The return now enters the right atrium through the coronary sinus. Urinary and airway routes have separate tags. The direct pulmonary connection now parallels the pulmonary bed.

## Refinement and repeatable checks

The first inspection exposed 16 bad finger edges and abrupt vessel ends. A half-pitch grid across the fingers closed the hand without a second mesh. I tapered the branches, fitted the stomach and coils, and joined perforators at shared waypoints. The second inspection exposed a tight popliteal turn and a 60.1 ms build. I relaxed the knee and intestinal bends, reflected directly into typed buffers and used 0.054 units across the trunk and 0.027 across the fingers. I repeated the same eight views and all four close-ups after the changes.

With Sanctum responding on loopback port 8765, run from its directory. The [loupe](../anatomy-loupe.mjs) intercepts the module for its own page only. The input can be any candidate path. Output includes the 2400 × 1400 comparison, both 1200 px body strips, four 3.5× close-ups and a JSON report.

```sh
~/lanes/heavy.sh node anatomy-loupe.mjs anatomy.js /tmp/anatomy-loupe/recheck
```

- [Geometry](anatomy.json) spans X ±2.353 and Y −5.004 to +4.998. The static skin and heart are each connected and closed. All three meshes have finite nonzero normals and no inverted or flat triangles. The lumen and section ends in the atlas may be open by design.
- At stress level 0.85, no pixel in any macro or sampled crossing reached 250 on all RGB channels. The arch, cavae, iliocaval and femoral windows retained 193, 175, 183 and 168 populated luminance levels. On [master before this change](https://github.com/ShanesNotes/nightingale-sanctum/blob/7aaa9b7/screenshots/bench-study-3-bone.png), the iliocaval and femoral windows had 3,242 and 2,722 near-white pixels.
- With the veil up, there were zero solid `#79e1c9` pixels, zero reads of the probed hidden channels and zero changed bytes after injecting hidden state. Varying reserve changed 34,801 bytes. With the veil down, each chamber, venous volume, interstitial water, sympathetic drive, time, comparison and fault changed pixels. Restoring the frame reproduced it byte for byte.
- The 520 × 720 draw test used 24 submissions. The readback column includes a one-pixel synchronization. Bench's standard [fault test](../screenshots/fault.png) shows the apparatus. The [additional view](../screenshots/fault-anatomy.png) selects Study, Fault, projection 3 and Jump at the final accepted sample (512.124830593 s, RA 0.000887).
- At macro scale some digits and small branches show facets. The three transparent layers draw in a fixed order. This preserves predictable contrast at the console size and can simplify depth cues at extreme angles.

## Console proof

The instrument ran locally against engine input `4657e56bb0fd940f35bd6bedc808cf27939385cf`. The [checkout](checkout.txt) stayed clean on main. The [live check](live.json) reached Git, the local tracker, GitHub, the host and the Ryzen GPU. The original instrument is preserved at [v1-post-gemini-r3](https://github.com/ShanesNotes/nightingale-sanctum/tree/v1-post-gemini-r3).

## See one decision

| At the glass | Vigil | Bone |
| --- | --- | --- |
| Paused at 05:00 | [Bedside](../screenshots/bedside-vigil.png) | [Bedside](../screenshots/bedside-bone.png) |
| A note and a vital alongside both traces | [Chart](../screenshots/chart-vigil.png) | [Chart](../screenshots/chart-bone.png) |
| Measured pressure outside the band at 05:12 | [Departure](../screenshots/departure-vigil.png) | [Departure](../screenshots/departure-bone.png) |
| State, estimate and original choice at 05:20 | [Debrief](../screenshots/debrief-vigil.png) | [Debrief](../screenshots/debrief-bone.png) |
| Two similar histories | [Differential](../screenshots/twin-vigil.png) | [Differential](../screenshots/twin-bone.png) |
| Histories and differences revealed | [Compare](../screenshots/comparison-vigil.png) | [Compare](../screenshots/comparison-bone.png) |
| Build with 30 pools and 138 holds | [Apparatus](../screenshots/bench-forge-1-vigil.png) | [Apparatus](../screenshots/bench-forge-1-bone.png) |
| Replay the phase portrait | [Phase](../screenshots/bench-study-2-vigil.png) | [Phase](../screenshots/bench-study-2-bone.png) |

[Amend at 05:20](../screenshots/amended.png) · [Rewind to 05:05](../screenshots/rewound.png) · [Read the agent file](../screenshots/agent-note.png) · [Try Wait against the Stand ghost](../screenshots/ghost.png) · [B1 refusal](../screenshots/fault.png) · [Agent Gym](../screenshots/agent-gym.png) · [Laptop](../screenshots/laptop.png) · [Phone](../screenshots/mobile.png)

## What passed

The [verification guide](../.agents/skills/verify-sanctum/SKILL.md) gives the commands. The heavy runner wrapped each test, pilot and browser job. Chromium reached the existing server on port 8765. The 05:20 amendment disappeared at 05:05 in the chart and the agent tree. The 50 screenshot hashes matched and every capture issued at least one draw call. I inspected Bedside, Chart, departure, debrief, Twin Mask, comparison, Bench Study and Bench twins in both finishes at native size, plus both fault views.

- [30 Python tests](data.log) passed. The veiled endpoint served eight histories and courses with the State reader disabled. HTTP checks covered late messages, sub-nanosecond boundaries, read-only agent access, invalid amendments, backdated writes, permanent write freeze and honest spectator state across Bench-to-Bedside transitions, and fresh veiled in-place resets via `POST /api/session/reset`.
- The [archived pilot](belief.log) reproduced 512 paths, two ablations, 12 rankings and 36 messages. Its water paths inform the leg estimate. The pressure horizon is an unvalidated projection from response draws and nine training histories. It uses no held-out future measurements. The separate 100 Hz strip supplies no values to this forecast.
- [Chromium 159.0.8154.58](verify.json) ran through the console on AMD Radeon Graphics via ANGLE. It inspected 67 bedside responses, compared agent text against the glass encounter, exercised 18 Bench settings, and captured 50 images. Console errors, warnings, page errors and WebGL errors were all zero. Permanent regression gates verified 3D safe-corridor centering and zero chrome overlap across 21 Bedside, Differential and Bench configurations (`maxDx = 0 px`, `maxDy = 0 px`, `0 px` overlap with `.selector`, `.twin-shutter` and `#upper`), file-browser row aspect across all four opens (`width >= 300.83 px`, `height <= 47.38 px`), Differential's `Bed B · MAP` forecast plot, honest unveiled Bench-to-Bedside spectator review, in-place `New encounter` reset, and cursor stability during delayed Unveil.
- At 1440 × 900 the [original reading](https://github.com/ShanesNotes/nightingale-sanctum/blob/v1-post-gemini-r3/evidence/word-count.json) was 131 words and 41 controls. [Both finishes](word-count.json) now have 31 visible text words, eight canvas labels (39 words total) and 12 controls, header included. The original count did not include canvas labels.

## Frame timing

Each run sampled 11 playing configurations at 1440 × 900. Values below give the worst p95 across configurations. Submission measures synchronous work in the draw callback. Callback interval includes the browser's scheduling and refresh cadence.

| Chromium mode | Samples | Lowest callback rate | Submission p95 | Interval p95 | Intervals over 20 ms |
| --- | ---: | ---: | ---: | ---: | ---: |
| [Refresh limited](vsync.json) | 1,255 | 60.00 fps | 5.3 ms | 16.8 ms | 0 |
| [Uncapped](uncapped.json) | 26,310 | 359.45/s | 2.2 ms | 5.4 ms | 3 |

Refresh-limited submission p95 was 3.5 ms for Bedside and 1.8 ms for Chart. Both comparison and the paired apparatus reached 5.3 ms. The longest refresh-limited interval was 16.8 ms. Uncapped, two Chart callbacks exceeded 20 ms (maximum 34.1 ms) and one Twin Mask callback reached 20.3 ms. These measurements cover headless Chromium callbacks. Physical display scanout and clinical performance are outside the test.

## Reproduction boundary

The operator chooses the replay clock. Sessions live in memory and the operator can request Bench or Unveil explicitly. An agent reader cannot promote itself, write to the chart or fetch privileged data with its read key. Replaying a different course leaves the original record frozen and the alternate decision unscored. No remote identity service, live solver session or clinical validation is implied.

Run `sha256sum -c evidence/SHA256SUMS` from the repository root to check the saved build and evidence before repeating the run. Fresh renders and live readings produce new hashes.
