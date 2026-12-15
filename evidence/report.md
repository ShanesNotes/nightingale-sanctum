# Sanctum verification

Engine input `4657e56bb0fd940f35bd6bedc808cf27939385cf` on main. [Checkout](checkout.txt) · [Live sources](live.json) · [Census and replay tests](data.log) · [Pilot verification](belief.log)

All patient data are synthetic. The standalone prototype reads a source snapshot and earlier archived runs. No Rust build, checked-in clinical workspace service, external deployment or independent clinical assessment is part of this proof.

## Browser

`node verify.mjs` passed in Chromium 159.0.8154.58 at 1440 × 900 using ANGLE (AMD, AMD Radeon Graphics (radeonsi rembrandt ACO), OpenGL ES 3.2). All 36 configurations passed the screen layout and GL error checks. The [full report](verify.json) covers 53 PNGs with matching hashes, zero console errors, zero warnings and zero WebGL errors.

| Workspace | Projection | Vigil RN | Vigil Theoria | Bone RN | Bone Theoria |
|---|---|---|---|---|---|
| Bedside | Glass | [View](../screenshots/bed-1-vigil-rn.png) | [View](../screenshots/bed-1-vigil-theoria.png) | [View](../screenshots/bed-1-bone-rn.png) | [View](../screenshots/bed-1-bone-theoria.png) |
| Bedside | Phase | [View](../screenshots/bed-2-vigil-rn.png) | [View](../screenshots/bed-2-vigil-theoria.png) | [View](../screenshots/bed-2-bone-rn.png) | [View](../screenshots/bed-2-bone-theoria.png) |
| Bedside | Anatomy | [View](../screenshots/bed-3-vigil-rn.png) | [View](../screenshots/bed-3-vigil-theoria.png) | [View](../screenshots/bed-3-bone-rn.png) | [View](../screenshots/bed-3-bone-theoria.png) |
| Forge | Glass | [View](../screenshots/forge-1-vigil-rn.png) | [View](../screenshots/forge-1-vigil-theoria.png) | [View](../screenshots/forge-1-bone-rn.png) | [View](../screenshots/forge-1-bone-theoria.png) |
| Forge | Phase | [View](../screenshots/forge-2-vigil-rn.png) | [View](../screenshots/forge-2-vigil-theoria.png) | [View](../screenshots/forge-2-bone-rn.png) | [View](../screenshots/forge-2-bone-theoria.png) |
| Forge | Anatomy | [View](../screenshots/forge-3-vigil-rn.png) | [View](../screenshots/forge-3-vigil-theoria.png) | [View](../screenshots/forge-3-bone-rn.png) | [View](../screenshots/forge-3-bone-theoria.png) |
| Twin Mask | Glass | [View](../screenshots/arena-1-vigil-rn.png) | [View](../screenshots/arena-1-vigil-theoria.png) | [View](../screenshots/arena-1-bone-rn.png) | [View](../screenshots/arena-1-bone-theoria.png) |
| Twin Mask | Phase | [View](../screenshots/arena-2-vigil-rn.png) | [View](../screenshots/arena-2-vigil-theoria.png) | [View](../screenshots/arena-2-bone-rn.png) | [View](../screenshots/arena-2-bone-theoria.png) |
| Twin Mask | Anatomy | [View](../screenshots/arena-3-vigil-rn.png) | [View](../screenshots/arena-3-vigil-theoria.png) | [View](../screenshots/arena-3-bone-rn.png) | [View](../screenshots/arena-3-bone-theoria.png) |

Additional surfaces include [baseline](../screenshots/baseline.png), [debrief](../screenshots/debrief.png), [agent gym](../screenshots/agent-gym.png), [salt](../screenshots/salt.png), [chart](../screenshots/chart.png), [memory](../screenshots/memory.png), [paths](../screenshots/paths.png), [water phase](../screenshots/water-phase.png), [fault](../screenshots/fault.png), [systems](../screenshots/systems.png), [network](../screenshots/network.png), [inspector holds](../screenshots/inspector-holds.png), [inspector tickets](../screenshots/inspector-tickets.png), [inspector systems](../screenshots/inspector-systems.png), [inspector live](../screenshots/inspector-live.png), [laptop](../screenshots/laptop.png), [mobile](../screenshots/mobile.png).

## Timing

`node measure.mjs` and `node measure.mjs --uncapped` recorded animation callback spacings and synchronous JavaScript submission time over nominal 1.9-second windows after 550 ms of warm-up. The samples include work from the rendering loop. They do not measure physical panel scanout or GPU completion fences. [Refresh-limited data](vsync.json) · [Uncapped data](uncapped.json)

| Workspace | Projection | Refresh-limited fps | Submission p95, ms | Uncapped interval p95, ms | Uncapped maximum, ms |
|---|---|---:|---:|---:|---:|
| Bedside | Anatomy | 60.00 | 2.4 | 6.4 | 14.5 |
| Bedside | Glass | 60.00 | 2.4 | 3.5 | 12.2 |
| Bedside | Phase | 60.00 | 2.5 | 3.4 | 12 |
| Twin Mask | Anatomy | 60.00 | 3.2 | 4.8 | 11.7 |
| Twin Mask | Glass | 59.48 | 4.9 | 6.7 | 15.1 |
| Twin Mask | Phase | 60.01 | 3.7 | 4.1 | 9.8 |
| Forge | Anatomy | 60.00 | 2.4 | 2.6 | 18.6 |
| Forge | Glass | 60.01 | 2.4 | 3.7 | 22.9 |
| Forge | Phase | 60.01 | 2.8 | 3.8 | 15.9 |

Of 1,028 refresh-limited callbacks, 1 was spaced more than 20 ms apart (33.4 ms, in Twin Mask Glass). The 60 Hz refresh period is 16.67 ms. Uncapped, the slowest configuration's p95 interval was 6.7 ms. Across 12,015 intervals, 6 reached or exceeded 16.6 ms. The longest was 22.9 ms.

The machine was running other jobs during these runs, at a load average of 12 to 16. Two uncapped runs taken under that load failed the script's 16.6 ms p95 limit (slowest p95 interval 33.8 ms and 38.1 ms) and a third passed; the table holds the third. The uncapped figures therefore show what the page can do, not a floor it holds under load. The refresh-limited run passed on its first attempt.

The [detector log](design.json) is from the first build's stylesheet and was not rerun after the refinement below. Inspect small typography at the intended display size.

## Refinement

The screenshots and figures above are of the build after three refinement rounds and a leader adjustment; [REPORT-gemini.md](../REPORT-gemini.md) lists the changes and [DESIGN.md](../DESIGN.md) holds the hue table. The first build is kept whole at `~/lanes/nightingale-sanctum-astra-v1`. The rounds changed the page's markup, stylesheet and browser modules, and the port line of `verify.mjs` and `measure.mjs`. No Python source, test or data file changed, and the 13 census and replay tests passed again on this build; the [test log](data.log) and [pilot log](belief.log) are the first build's.

What a viewer sees differently: the chamber has no background grid; label leaders are thin lines at 42% opacity that brighten on hover or focus; the Twin Mask side cards show only heart rate and pressure, and the difference panel carries the rest; the first-flight cue is a single lamp; the limits are one line; eight 16 px fasteners hold the corners.

## Evidence limits

The independent 100 Hz strip and chart are synchronized by elapsed time only. The chart replays arrival at availability and supports local session notes. The two histories coincide only at display resolution. The experimental schedule dial never changes the solver. Policy evaluation covers the twelve archived pilot cases. The gym round trip used the archived model's own predictions as an identity test.

## Design recommendation

Start in [Anatomy](../screenshots/bed-3-vigil-rn.png). A learner can see the venous change in the legs while reading the heart and the sympathetic signal on the same screen. Switch to [Apparatus](../screenshots/bed-1-bone-theoria.png) to inspect where water went, or open the [B1 stop](../screenshots/fault.png) to read its final four edges. [Phase space](../screenshots/arena-2-vigil-rn.png) earns its place in a debrief where the two models' paths can sit side by side without covering the patient.
