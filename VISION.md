# Nightingale front end: what it reaches for

Shane's answers from 2026-12-15, distilled for whoever builds next. Read it whole before changing what the Sanctum's glass shows. `DESIGN.md` rules the look and `README.md` says what the build does today. This file says where the front end is going and how it stays ambitious.

## Where the work is

- **Latest build:** `~/lanes/nightingale-sanctum` (`v2.1`). Run `python3 server.py` and open http://127.0.0.1:8765/. `v1-post-gemini-r3` preserves the first three-pass prototype.
- **Proving a change:** `.agents/skills/verify-sanctum/SKILL.md` (run browser gates under `~/lanes/heavy.sh` on `beelink`).
- **The engine and its words:** `~/nightingale`, read-only from here. `GLOSSARY.md` defines each capitalised engine word below, and `docs/srs.md` binds.

The instrument has one chassis and two sights (`Bedside` + its paired-patient comparison mode wearing `THEORIA`, and `Bench` wearing `OIKONOMIA`), with a slide-out right-hand slate for `Chart` and `Debrief` plus an `as_of(t)` `Encounter files` projection for agents. Today's captures come from the four-system slice (heart and vessels, fluids, kidney, baroreflex), so arterial pressure and heart rate are the live bedside channels in hand while whole-body respiratory, `SpO2`, temperature and `ECG` lenses follow.

## How to read the tags

- **[Shane, date]**: his words, quoted as typed. Recorded preferences carry dates "cus they could be stale" [Shane, 2026-11-11].
- **[yes]**: a recommendation he confirmed directly.
- **[round 3]**: accepted as a whole round; his to strike item by item.
- **[mine]**: an architectural reach not yet tested on glass; his to strike.

**The model** (`Theoria`) is the learned world model that the engine teaches (`ng.belief/1`). **The glass** is the instrument's screen.

## The idea

A simulated patient has four things no real one has: a truth that can be shown, a time that can be rewound, a model that the truth has taught, and the same bedside for a person and an agent. The front end is one instrument built on those four.

A hospital can already buy a monitor and a chart. Here they are the **floor**, built to the north star's standard: a monitor "believable to a nurse who works with one every shift" [Shane, nightingale-pulse at `bdc01c56`], with no invention spent on them. Everything above the floor uses a **power** (section 2).

What Shane has said the front end is for:

- Today: "i necesaarily need visual of what we are building so we can pivot quick and steer, also proof of concept". [Shane, 2026-12-15]
- Products he sees: 'a "pulse physiology" type of deployment', the clinical workspace "which is a reimagined EHR", and products "packaged and deployed for ai agents as 'users'". [Shane, 2026-12-15]
- Browser WebGL + Python is the rapid optical wind-tunnel; production splits deterministic Rust physics (Layer 0), a native Rust session/veil host (Layer 1), and thin native glass (Tauri) + POSIX files for 1,000x parallel Agent Gym runs (Layer 2). [yes]
- One front end: chart, monitor and patient "intimately seamless (although still separate in important ways)" [Shane, 2026-11-09], with "signal vs noise. Less is more" [Shane, 2026-12-15].

## 1. Sight: who sees what, and when

Two sights of the one patient, served across **glass** for people and **files and tools** (`tree/`) for agents:

- **Bedside**: monitor Observations, the `as_of(t)` Chart, and the model's Belief (`ng.belief/1`). Zero inside State crosses `/api/bedside/*`.
- **Bench**: inside State, pools, faults and branches (`/api/unveil/*`). Visiting Bench or Unveil permanently marks the encounter `spectator` (read-only chart, never re-veiled).

| Who | During a run | After it |
|---|---|---|
| The model, in training | Bench (Teacher runs) | |
| The model, in use (`Theoria`) | Observations and the Chart | graded against State |
| Clinician or learner | Bedside (veiled) | unveiled (`Debrief` + `Ghost`) |
| Agent in a product (`Praxis`) | Bedside, through `tree/` files | scored on physiology from State it never saw |
| Builder or educator | Bench (`spectator`) | Bench; never scored |

## 2. The four powers and the debrief contract

| Power | Only a simulated patient has | On the glass |
|---|---|---|
| **Unveil** | a truth that can be shown afterwards | Inside State fills the body in kept light; Truth, Knowable and Acted are compared |
| **Branch** | a time that forks | After the run: Rewind and try another course alongside the pale **ghost** of the first |
| **Belief** | a model taught by the truth | Inference drawn in **lent light** directly on the body and trace horizon |
| **Parity** | the same patient for people and agents | Every bedside fact is also an `as_of(t)` text file, and every act enters the Boundary port |

Three debrief and chart rules [Shane, 2026-12-15]:

- **The belief body and ideal observer.** While veiled, the anatomy sits in translucent lent light and fills with solid kept light on Unveil. Debrief separates **Truth** (State), **Knowable** (`Theoria` Belief `as_of(t)`), and **Charted & Acted** so `Truth - Knowable` grades the model and `Knowable - Acted` spares the clinician hindsight.
- **Never grade charting ("no Karen mode").** Documentation completeness and regulatory care-plan checkboxes are never scored; **patient physiology is the only outcome**. The chart freezes `as_of(t)` arrivals as an anti-hindsight flight recorder, while causal action-to-evidence links index automatically in the background to curate context for `Praxis` and train `Theoria` without clerical tax.
- **Open loops vs. institutional policy.** A shift worklist is a cybernetic strange loop of unclosed feedback: *therapeutic* (action given -> expected cone response), *diagnostic* (lab collected -> awaiting arrival), and *order / institutional policy* (order sets and CMS / Joint Commission bundles). Pairing generic protocols against patient-specific physiology tests real bedside discernment: recognizing when a standard bundle (e.g. a `30 mL/kg` fluid bolus in RV failure) hurts *this* patient, holding the protocol, and escalating with causal evidence.

## 3. Two-layer expectation alarms and shift pacing

"if we can integrate a trainied world model, then we could reduce the noise of the clinician facing ui and also have the model not see the underlying simulation and that is an exciting future". [Shane, 2026-12-15]

- **Kept light (Layer 1 safety floor: Monitor Alarms).** Numerics, traces and hard physiological limit alarms (`MAP < 60`, `SpO2 < 88`) are the body's own and never dim or mute.
- **Lent light (Layer 2 contextual surprise: `Theoria` Attention).** Classic threshold alarms cause alarm fatigue; arterial-waveform ML (FloTrac / Acumen HPI) misses chart and treatment context; EHR advisories (Epic Sepsis BPAs) miss continuous waveform physics and interrupt care with confounded modal checklists. Because `Theoria` conditions on **both** `100 Hz` waveform morphology and causal `as_of(t)` chart actions/labs [Shane, 2026-12-15]:
  1. **Dark cockpit (`signal is surprise`).** Expected transients (standing, brief titration) stay inside `Theoria`'s 64-path horizon cone and light nothing.
  2. **Early departure, zero BPA popups.** When a patient fails to climb after a bolus or drifts outside the expected cone *before* crossing a static threshold, amber marks the departure directly on the trace, and candidate actions preview counterfactual cones on the glass instead of popping up compliance dialogs.
  3. **One question (`Diakrisis`).** When Metamers fit current vitals alike, `Theoria` ranks the single passive wait, bedside assessment, lab or maneuver with highest information gain.
- **Seeded Director and Adaptive Time Warp (the gameplay loop).** Layer 0 physics stays 100% deterministic (preserving Unveil, Rewind and Ghost), while a seeded Layer 1 **Encounter Director** draws hidden patient traits, pre-shift history and stochastic hospital friction (lab turnaround jitter, delivery lag, unscheduled events) [Shane, 2026-12-15]. Shift time cruises at `16x-32x` across slow fluid/electrolyte arcs and auto-drops to `1x` real-time the instant an Open Loop lands or a trace departs `Theoria`'s cone.

## 4. The quiet glass

1. **Dark at rest.** The patient, the trace and a handful of numbers. Everything else appears when it matters or when asked.
2. **Bedside words on the glass.** "the glossary is for engineering, bedside words are what we are building". [Shane, 2026-12-15] Ticket numbers, schema names and run codes live at the Bench.
3. **A budget held by a check.** `node word-count.mjs` caps resting `1440 x 900` Bedside at **40 words and 12 controls**, header and canvas scales included (`verify.mjs` fails over cap). The cap moves only on Shane's word after seeing a screenshot.
4. **Greek once on the nameplate.** `NIGHTINGALE · THEORIA` at Bedside and `NIGHTINGALE · OIKONOMIA` at Bench carry model and version identity on the diegetic benchtop bezel (`Vigil` anodized or `Bone` enamel), with no space motifs and no jargon toggle.

## 5. Staying ambitious

Run these on every change: **Floor test** (build standard bedside surfaces until a nurse believes them, then put invention above the floor), **Power test** (every added surface uses Unveil, Branch, Belief or Parity), **Sight test** (zero State on Bedside wire; never re-veil a spectator session), **Budget test** (`<= 40` words / `<= 12` controls at rest), **Centering test** (`sanctum.framing()` `<= 4 px` in safe corridors, `0 px` overlap), and **Glance test** (from across the room in one second: is this patient all right?).

| The pull | The answer |
|---|---|
| A dashboard that shows everything | Dark cockpit and the 40-word / 12-control budget |
| An "AI insights" sidebar or modal Epic BPA popup | `Theoria` draws counterfactual cones in lent light on the trace itself |
| Punitive chart-completion scoring | Grade physiology only; auto-index causal links in the background |
| Scripted fake vital deteriorations | Deterministic physics + seeded Encounter Director + Adaptive Time Warp |
| A restart button | Rewind and the racing ghost (plus in-place `New encounter`) |
| Debug text on the glass | The Bench |

## 6. Open, and Shane's

- Replacing the working tab name `Twin Mask` with a sharper clinical or optical word (and deciding whether paired-patient comparison stays a top-bar tab or an exercise mode).
- Whole-body bedside monitor lens (`Lead II ECG` marked `convention`, `100 Hz ABP`, `SpO2 + Pleth`, `EtCO2 / RR`, `Temp`) and whether the 4-sweep monitor stack stays right-of-patient once all five vitals land.
- Whether lent light can be toggled off for unaided baseline runs (still graded against `Knowable` afterwards).
- First `Open Loops` + `Order Set / Protocol Hold` encounter story once Stage 2/3 interventions unpark.
- Packaging Layer 1 (native Rust host daemon) + Layer 2 (Tauri desktop glass + headless Agent Gym `tree/` runner).

## Bounds

Every value is synthetic and the instrument says `NONCLINICAL`. The SRS: "It is for teaching and never informs the care of a real patient." The Sanctum reads the engine checkout and never starts or writes it.
