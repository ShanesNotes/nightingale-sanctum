# Nightingale front end: what it reaches for

Shane's answers from a grilling session on 2026-12-15, distilled for whoever builds next. Read it whole before changing what the Sanctum's glass shows. `DESIGN.md` rules the look and `README.md` says what the build does today. This file says where the front end is going and how it stays ambitious.

## Where the work is

- **Latest build:** this folder, `~/lanes/nightingale-sanctum`. Run `python3 server.py` and open http://127.0.0.1:8765/. It is the first build after three Gemini refinement passes and a pass on the anatomy's callout lines. `evidence/report.md` holds the checks of 2026-12-15.
- **Proving a change:** `.agents/skills/verify-sanctum/SKILL.md`. On this machine a browser step goes through the shared job wrapper, as in `~/lanes/heavy.sh node verify.mjs`.
- **First build, kept whole:** `~/lanes/nightingale-sanctum-astra-v1`.
- **History of those passes:** `~/lanes/nightingale-sanctum-gemini`, a git copy. Its last commit, `d2dab04`, holds the same code as this folder. This file and `word-count.mjs` came after it.
- **The engine and its words:** `~/nightingale`, read-only from here. `GLOSSARY.md` defines each capitalised engine word below, and `docs/srs.md` binds.

The build today has three modes: Forge (the engine's build and its graphs), Bedside (the patient, a pressure strip, a chart, a belief panel and a choice of tests) and Twin Mask (two masked histories, an unveil switch and an agent gym). Each shows the patient in three projections: Apparatus, Phase space and Anatomy. An RN/Φ switch swaps plain labels for Greek ones. Its recordings come from the engine's four-system slice (heart and vessels, fluids, kidney, baroreflex), so arterial pressure and heart rate are the only bedside channels in hand.

## How to read the tags

- **[Shane, date]**: his words, quoted as typed. He asked on 2026-11-11 that recorded preferences be cited, "cus they could be stale".
- **[yes]**: my recommendation in the session's first two rounds of questions, and he said yes.
- **[round 3]**: the third round. He answered it as a whole with "ok great", not item by item.
- **[mine]**: my reach or inference, never put to him. His to strike.

**The model** below is the learned model that the engine teaches (the repo's generative physiology line). In the build its stand-in is the approximate pilot that `belief.py` reads. **The glass** is the instrument's screen.

## The idea

A simulated patient has four things no real one has: a truth that can be shown, a time that can be rewound, a model that the truth has taught, and the same bedside for a person and an agent. The front end is one instrument built on those four.

A hospital can already buy a monitor and a chart. Here they are the **floor**, built to the north star's standard, a monitor "believable to a nurse who works with one every shift" [Shane's north star, nightingale-pulse at `bdc01c56`], with no invention spent on them. Everything above the floor uses a **power** (section 2). That is how the work stays ambitious. [yes in part: he answered each power and did not contest the test]

What Shane has said the front end is for:

- Today: "i necesaarily need visual of what we are building so we can pivot quick and steer, also proof of concept". [Shane, 2026-12-15]
- Products he sees: 'a "pulse physiology" type of deployment', the clinical workspace "which is a reimagined EHR", and products "packaged and deployed for ai agents as 'users'". Which comes first is "still up for development". [Shane, 2026-12-15]
- One front end. The instrument is the frame and the chart is a surface inside it. [yes] Earlier he wanted chart, monitor and patient "intimately seamless (although still separate in important ways)". [Shane, 2026-11-09]
- "Really want to focus on signal vs noise. Less is more". The Sanctum is "overly wordy and technical as it stands but its good bones to work with". [Shane, 2026-12-15]
- The look stays: "i do like this visual direction for sure". [Shane, 2026-12-15]

## 1. Sight: who sees what, and when

Two sights of the one patient:

- **Bedside**: what a bedside has. The monitor's Observations and the Chart, plus the Belief the model forms from those two.
- **Bench**: the inside as well. State, faults and branches.

Two surfaces carry each sight with the same facts: **glass** for people, **files and tools** for agents. [yes; working names] The Sanctum's Bedside mode is not yet the Bedside sight, as the end of this section shows.

Shane's pushback set the rule: "who sees what and when". Model training needs "full visibility", in a product "the agent shouldnt see the underlying engine", and a trained model that does "not see the underlying simulation" is "an exciting future". [Shane, 2026-12-15]

| Who | During a run | After it |
|---|---|---|
| The model, in training | Bench | |
| The model, in use | Observations and the Chart | graded against State |
| Clinician or learner | Bedside | unveiled |
| Agent in a product | Bedside, through files | scored from State it never saw |
| Builder or educator | Bench | Bench. A run driven this way is never scored |

[round 3]

Handles: **fog of war** during the run, **spectator** for the builder's or educator's view of a run, **privileged information** for training, **unveil** afterwards.

Building it [mine]: the Bedside is served bedside facts and nothing else, so there is nothing to peek at. In the engine, unveil is a Replay of the run's Event log through a wider Lens. The glossary says a new Lens "applies to any replay without changing physiology" (invariant I7). The Sanctum never runs the engine. Its recordings already hold the readings and the inside, and today one response, `/api/replay/<key>`, carries both to the page whatever the mode. So the Bedside mode prints inside volumes (leg veins, right atrium) as recorded values. Here the rule means two responses: bedside facts first, and the inside only when unveil asks.

## 2. The four powers

Every surface above the floor names the power it uses.

| Power | Only a simulated patient has | On the glass |
|---|---|---|
| **Unveil** | a truth that can be shown afterwards | At debrief the inside appears, and every reading, chart entry and belief is graded against it |
| **Branch** | a time that forks | After the run: Rewind to an instant and try another course. The first course stays beside it as a **ghost**, drawn pale the way a racing game keeps the last lap's car |
| **Belief** | a model taught by the truth | Inference as a visible, labelled object in **lent light** (section 3) |
| **Parity** | the same patient for people and agents | Every fact on the glass is also a file, and every act goes through one door, the Boundary port |

- Unveil: "veiling/unveiling is a good idea - dont know how to implement". [Shane, 2026-12-15] Section 1 says how.
- Branch: during a run, time only moves forward, with pause and Pace. Forks stay out of sight until the run is over. [round 3] Before that he was "not sure on the visibility of time forks". [Shane, 2026-12-15]
- Belief is the glossary's word for what the model infers in use. Its training runs are Teacher runs.
- Parity: an agent product is an agent at the Bedside, scored from the Bench. [yes] A builder then watches an agent's run on the glass as a spectator, exactly as they would watch a learner's. [mine]

Two reaches for the debrief [mine]:

- **The belief body.** At the Bedside the anatomy is drawn in lent light, because nothing inside it is a reading. On unveil it fills with kept light, and the difference between the two is the lesson.
- **The knowable line.** Debrief shows three tracks: what was true (State), what was knowable, and what was charted. The knowable track is Belief as of each instant. It stands in for the **ideal observer**, the best read anyone could make from the bedside alone. Truth against knowable grades the model. Knowable against charted grades the clinician or the agent, and spares them hindsight.

## 3. The model is the instrument's sight

"if we can integrate a trainied world model, then we could reduce the noise of the clinician facing ui and also have the model not see the underlying simulation and that is an exciting future". [Shane, 2026-12-15]

So the model is what makes the glass quiet. It is not one more panel on it. [round 3] A smaller first placing, the model as a third element beside chart and monitor, drew "Your lack of ambition on this question is concerning, but yes". [Shane, 2026-12-15]

Two kinds of light:

- **Kept light** is the monitor's. Its numerics, traces and alarms are the body's own and never dim. The monitor "never shows a value the body did not produce" (SRS section 6), so it gains a channel only when the engine produces one. This is the floor.
- **Lent light** is the model's: pale, dashed and translucent, as `DESIGN.md` already draws the approximate model. The glossary makes Belief its own kind of fact, one that "carries an untested, approximate or validated provenance label and never writes state, observations or the chart".

What the model does with its light, during the run [round 3]:

1. **Dark cockpit.** While the patient does what the model expects, nothing else is lit. **Signal is surprise**: what lights is the gap between expected and observed.
2. **Horizon.** Each trace runs past now into a pale cone of the next minutes. A patient leaving the cone raises attention, in amber. (Round 3 called this the alarm. The SRS gives alarms to the monitor, so this file says attention. [mine])
3. **Reserve.** A few gauges of Belief, in lent light, for what is hidden and running out. They take the place of many inside numbers and serve the patient whose vitals look fine and are not.
4. **One question.** When two patients fit the readings equally (Metamers, in the glossary), it offers the single test that tells them apart. The glossary's Belief already carries each next reading's expected information gain.

Where the model can go, in rising order [mine; the last rung is his words]: **reader** (it forms Belief), **editor** (it decides what lights), **director** (it picks the next patient at the edge of what the learner or agent can read), and **author**, when the simulation can "'come alive' in natural adaptive paths" [Shane, 2026-11-11] with the engine keeping every course lawful.

## 4. The quiet glass

Four rules [round 3]:

1. **Dark at rest.** The patient, the trace and a handful of numbers. Everything else appears when it matters or when asked.
2. **Bedside words on the glass.** "the glossary is for engineering, bedside words are what we are building". [Shane, 2026-12-15] Engine words stay in code and files. Ticket numbers, schema names and run codes ("GP 19 / NOVEL 03 / FLAT") live at the Bench.
3. **A budget held by a check.** `node word-count.mjs` counts every visible word and control at rest, header included, and writes `evidence/word-count.json`. Today the Bedside mode holds 131 words and 41 controls in its Anatomy projection, and 136 and 42 in Apparatus. Cap each projection of the Bedside at 40 words and 12 controls to start, and make `verify.mjs` fail a build over the cap. The cap moves on Shane's word after he has seen a screenshot. Under a cap, a new word replaces an old one.
4. **Greek on the nameplate.** Greek words "carry symbolic weight that can carry verisoining and product naming (i.e claude fable)". [Shane, 2026-12-15] A Greek name appears once, as on an instrument's model plate, and the RN/Φ switch leaves the glass. `~/memory/Projects/Nightingale/Symbolic-Lexicon.md` holds the names in hand, among them Theoria for the model and Oikonomia for the body.

The instrument is **diegetic**: every mark belongs to one physical device. [mine; it restates `DESIGN.md`] "the screws add character (my taste) but could be done better". [Shane, 2026-12-15]

The register is a research instrument. Game-engine ideas serve as mechanisms (fog of war, ghost, spectator, director) and the glass keeps the instrument's dress: "the game vision is stale due to the coding agents tendency to get sloppy and gamified". [Shane, 2026-11-09]

Four display strings use a glossary word with another meaning: "138 seals", "resistance ledger", "Memory lens" and "Score estimate". Twin Mask's code id, `arena`, is a fifth. Each needs a bedside word or the glossary's own sense.

## 5. Staying ambitious

Run these on every change:

- **Floor test.** Could a hospital buy this surface today? Then build it until a nurse believes it, and stop. Invention goes above the floor.
- **Power test.** Name the power the surface uses. A surface with none stays off the glass.
- **Sight test.** Name who is looking and when, and read their row in section 1. At the Bedside, every value is a bedside fact in kept light or a belief in lent light.
- **Budget test.** `word-count.mjs` is under the cap.
- **Glance test.** At rest, from across the room, in one second: is this patient all right? [mine]
- **Steer test.** The work ends in a screenshot of one rung of the ladder below, which Shane can accept or redirect. A design fork arrives as two or three cheap options.

Each default an agent drifts to has its answer here:

| The pull | The answer |
|---|---|
| A dashboard that shows everything | Dark cockpit and the budget |
| An "AI insights" panel or a chat sidebar | The model draws in lent light on the glass itself |
| A restart button | Rewind and the ghost |
| Debug text on the glass | The Bench |
| Points, badges and levels | The debrief's graded gaps |

The ladder [mine]. Each rung is one demo, and the Sanctum already has bones for most:

| Rung | Shows | In the Sanctum today |
|---|---|---|
| 0 Floor | A monitor a nurse believes, on a quiet glass | Arterial strip, heart rate and mean pressure. ECG, SpO₂ and temperature wait on the engine |
| 1 Fog | The Bedside holds bedside facts only | Inside volumes print on the Bedside |
| 2 Unveil | Debrief: the belief body fills with kept light | An Unveil State switch, Compare and the teacher debrief |
| 3 Ghost | Rewind after the run, and the first course stays | A branching tape, Mark and Recall keys, four recorded courses |
| 4 Horizon | Traces run past now into a pale cone | A belief chart of 64 paths in its own panel |
| 5 Dark cockpit | The model decides what lights | Nothing yet |
| 6 One question | The test that splits two fits | Test selection with an information gain |
| 7 Parity | An agent runs the same patient and a builder spectates | An agent gym over 12 held-out cases |
| 8 Director, then author | The model picks the next patient, then writes courses | Nothing yet |

Where I would start [mine]: rungs 0 and 1 together. Both are subtraction, and Shane's standing word is "subtract before we add" [Shane, 2026-12-05, said of the engine repo].

## 6. Open, and Shane's

- Round 3 as a whole. Any item tagged [round 3] is his to strike.
- Which product and which user come first.
- Whether lent light is on during a scored run. On, the run tests the clinician with the instrument. Off, the knowable line grades an unaided read. [mine: one key, and the run records its position]
- The final names. Bench and Bedside are working names, and the glossary already has a "Bench integrator".
- What becomes of the three modes. Forge reads as the Bench, Bedside as the Bedside, and Twin Mask as the debrief plus the agent surface. [mine] Whether Forge's build telemetry (tickets, worktrees, machines) belongs in a product or stays his own steering view is open too.
- The shape of the files surface. His image is a workspace "akin to a codebase in a filesystem" [Shane, 2026-11-09], and the clinical workspace prototype already keeps the chart as a tree of text files (its ticket 02).
- Which reserves get a gauge.
- The cap's numbers, and whether the Bench has a cap.
- The Greek names for the product and its versions.
- The chart's layout inside the instrument. His pick among four layouts is still open in the clinical workspace line, which keeps owning what the chart holds. Ticket 06 in `~/nightingale/.scratch/clinical-workspace/issues/` plans that prototype's time-scrubber debrief and labelled belief display.

## Bounds

Every value is synthetic and the instrument says NONCLINICAL. The SRS: "It is for teaching and never informs the care of a real patient." The Sanctum reads the engine checkout and never starts or writes it.
