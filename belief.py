"""GP 19 readout. Run python3 -I -B belief.py --verify to replay against the raw files.
Run python3 -I -B belief.py --rebuild to regenerate belief-cones.json using gp-driver.
The server reads the three archived JSONs and the derived sample cache with stdlib only.
"""

import hashlib
import json
import math
import sys
from pathlib import Path

ROOT = Path.home() / "lanes/logs/ng-generative-physiology/gp19-pilot"
TOOLS = Path.home() / "nightingale/tools/generative-physiology"
DRIVER = Path.home() / "worktrees/ng-gp19-target/release/gp-driver"
CACHE = Path(__file__).with_name("belief-cones.json")
TWINS = ["novel_03", "novel_01"]
FILES = ["dataset.json", "trained_artifact.json", "pilot_report.json"]
ROWS = ["Retrieval × Engine", "Belief × Direct", "Retrieval × RK4", "Belief × RK4"]


def _read():
    raw = {name: (ROOT / name).read_bytes() for name in FILES}
    digests = {name: hashlib.sha256(data).hexdigest() for name, data in raw.items()}
    dataset, trained, report = map(json.loads, raw.values())
    if not (
        dataset["source_commit"] == trained["source_commit"] == report["dataset_source_commit"]
        and trained["kernel_digest"] == report["kernel_digest"]
    ):
        raise ValueError("GP 19 model, pilot and source identity mismatch")
    return dataset, trained, report, digests


def _particles(prediction, posture):
    particles = prediction["c_particles"]
    if posture == "stand":
        return particles

    # pilot_eval.py adapt_belief_posture scales only the late response for non-stand challenges.
    def ratio(a, b, floor):
        return min(1.25, max(0.15, a / max(abs(b), floor)))

    diag = prediction["diag_particles"]
    return [
        dict(
            action,
            late_rate=c["late_rate"] * ratio(action["rate_rise"], stand["rate_rise"], 0.05),
            late_pressure=c["late_pressure"] * ratio(action["pressure_fall"], stand["pressure_fall"], 0.5),
        )
        for c, action, stand in zip(particles, diag[posture], diag["stand"], strict=True)
    ]


def _predictions(trained):
    # The archived model predates the ng.belief/1 rename. Keep its bytes untouched.
    return trained.get("belief_predictions") or trained["yin_predictions"]


def belief():
    dataset, trained, report, digests = _read()
    cache = json.loads(CACHE.read_bytes())
    if cache["source"]["sha256"] != digests:
        raise ValueError(
            "GP 19 inputs changed. Rebuild the sample cache with python3 -I -B belief.py --rebuild"
        )
    manifest = report["artifact_manifest"]
    matrix = []
    for index, row in enumerate(sorted(report["matrix_2x2"])):
        scores = report["matrix_2x2"][row]["all_heldout"]
        pressure = scores["per_field"]["pressure_fall"]
        matrix.append(
            {
                "name": ROWS[index],
                "ablated": index >= 2,
                "mae": scores["overall_mae"],
                "rmse": scores["overall_rmse"],
                "pressure": pressure["mae"],
                "ratio": pressure["error_to_floor_ratio"],
            }
        )
    loop = report["closed_loop_eig"]
    policies = {
        key: loop[name]["overall_mae"]
        for key, name in (
            ("wait", "passive_observation"),
            ("random", "random_maneuver"),
            ("eig", "eig_selected"),
        )
    }
    cases = {}
    for case in dataset["cases"]:
        if case["split"] == "train":
            continue
        cid = case["case_id"]
        snapshot = case["snapshot"]["aligned"]
        particles = _particles(_predictions(trained)[cid], case["challenge_posture"])
        cases[cid] = {
            "posture": case["posture_at_as_of"],
            "challenge": case["challenge_posture"],
            "at": case["challenge_ms"] / 1000,
            "history": [[t / 1000, p] for t, p in case["prefix_schedule"]],
            "observed": {"pressure": snapshot["blood_pressure"][-1], "bpm": snapshot["rate"][-1] * 60},
            "particles": particles,
            "truth": case["c_targets"],
            "state": case["s_targets"],
            "floor": case["two_step_cap"]["abs_diff"]["pressure_fall"],
            "mean": {key: math.fsum(p[key] for p in particles) / len(particles) for key in particles[0]},
            **cache["cases"][cid],
        }
    return {
        "schema": cache["schema"],
        "claim": manifest["claim_label"],
        "level": manifest["claim_level"],
        "default": TWINS[0],
        "twins": TWINS,
        "asOf": dataset["as_of_ns"] / 1e9,
        "horizon": report["beelink_rk4_benchmark"]["until_s"],
        "floor": pressure["two_step_cap_floor_mae"],
        "matrix": matrix,
        "policies": policies,
        "cases": cases,
        "source": cache["source"],
        "weights": manifest["weights_sha256"],
        "sourceCommit": dataset["source_commit"],
        "latency": {
            "beliefMs": (report.get("belief_ryzen_summary") or report["yin_ryzen_summary"])[
                "p95_belief_eig_ms"
            ],
            "rk4Ms": report["beelink_rk4_benchmark"]["p95_wall_ms"],
        },
    }


def _cones(pilot, kernel, pools, case):
    """Row 4 starts from predicted pools and zero memory. No teacher target enters this rollout."""

    def advance(posture, initial, seconds):
        drive = pilot.POSTURE_DRIVES[posture]
        spec = pilot.write_stoich_spec(kernel, drive, initial, seconds * 1_000_000_000)
        batch = pilot.run_rust_rk4_batch(DRIVER, spec)
        if not (
            batch["batch_bit_parity"]
            and batch["particles"] == 64
            and batch["max_ledger_ratio"] <= 1
            and batch["excursions"] == 0
        ):
            raise ValueError(f"GP 19 rollout check failed at {posture} +{seconds}s")
        return [(z, m, [0.0]) for z, m in zip(batch["states"], batch["memories"], strict=True)]

    start = [(z, [0.0] * pilot.N_MEMORIES, [0.0]) for z in pools]
    flat = case["posture_at_as_of"]
    launch = advance(flat, start, (case["challenge_ms"] - 300_000) // 1000)
    seconds = [
        0,
        1,
        2,
        3,
        4,
        5,
        6,
        8,
        10,
        12,
        15,
        20,
        25,
        30,
        33,
        40,
        50,
        60,
        75,
        90,
        105,
        120,
        135,
        150,
        165,
        180,
        195,
        210,
        225,
        240,
        255,
        270,
        285,
        300,
    ]
    axes = [pilot.POOL_NAMES.index(name) for name in ("leg_veins", "leg_interstitium", "central_veins")]
    cones = {"times": seconds}
    for action in ("wait", "stand", "tilt", "sit"):
        paths = [[[0, 0, 0]] for _ in launch]
        for elapsed in seconds[1:]:
            # Restart each sample from the same boundary to preserve the solver's compensation history.
            state = advance(flat if action == "wait" else action, launch, elapsed)
            for path, (z, _, _), (origin, _, _) in zip(paths, state, launch, strict=True):
                path.append([round(z[j] - origin[j], 5) for j in axes])
        cones[action] = paths
    return cones


def _verify_ablations(pilot, dataset, trained, report, cases):
    train = [c for c in dataset["cases"] if c["split"] == "train"]
    held = [c for c in dataset["cases"] if c["case_id"] in cases]
    for row in (3, 4):
        means = []
        for case in held:
            cid = case["case_id"]
            pools = (
                _predictions(trained)[cid]["z300_particles"]
                if row == 4
                else pilot._resample_train_states(train, pilot.predict_retrieval_weights(case, train), 64)
            )
            # The archived schema is part of the pilot's residual noise seed even after the seam rename.
            seed = pilot.derive_inference_key(
                trained["kernel_digest"],
                case["snapshot"]["snapshot_digest"],
                cid,
                row,
                domain=trained["schema"] + ".inference",
            )
            result = pilot.rollout_c_via_rust(
                DRIVER,
                trained["kernel_params"],
                pools,
                [[0.0] * pilot.N_MEMORIES] * 64,
                [[0.0]] * 64,
                case["posture_at_as_of"],
                case["challenge_posture"],
                case["challenge_ms"],
                noise_seed_key=seed,
            )
            means.append(pilot._weighted_c_mean(result["c_particles"]))
            if cid in TWINS and row == 4:
                cones = cases[cid]["cones"]
                t = cones["times"].index(270)
                pairs = zip(result["chal_late"]["states"], result["ctrl_late"]["states"], strict=True)
                for i, (stand, wait) in enumerate(pairs):
                    for k, axis in enumerate((4, 5, 3)):
                        shown = cones["stand"][i][t][k] - cones["wait"][i][t][k]
                        if abs(shown - (stand[axis] - wait[axis])) > 1e-5:
                            raise ValueError(f"Pool path diverged from the 270 s pilot endpoint for {cid}")
        scores = pilot.summarize_c_errors(
            [c["c_targets"] for c in held], means, [c["two_step_cap"]["abs_diff"] for c in held]
        )
        matrix = report["matrix_2x2"]
        if scores != matrix[sorted(matrix)[row - 1]]["all_heldout"]:
            raise ValueError(f"RK4 row {row} does not reproduce archived scores")


def _derive(check_raw):
    sys.dont_write_bytecode = True
    sys.path.insert(0, str(TOOLS))
    import pilot_eval as pilot
    import pilot_library as library

    dataset, trained, report, digests = _read()
    kernel = trained["kernel_params"]
    manifest = report["artifact_manifest"]
    selected = {q["case_id"]: q for q in report["closed_loop_eig"]["choices"]}
    residual = kernel["c_readout"]["residual_std"]
    bounds = {
        k: max(v, floor) for k, v, floor in zip(pilot.C_FIELDS, residual, [0.015, 0.5, 0.005, 0.1], strict=True)
    }
    cases = {}
    for case in dataset["cases"]:
        if case["split"] == "train":
            continue
        cid = case["case_id"]
        if check_raw:
            snap = library.extract_causal_snapshot(
                Path(case["bundle_dir"]), posture_at_as_of=case["posture_at_as_of"]
            )
            ctrl = library.RunData.open(Path(case["ctrl_dir"]))
            chal = library.RunData.open(Path(case["chal_dir"]))
            if not (
                all(snap[k] == v for k, v in case["snapshot"].items())
                and library.extract_c_targets(ctrl, chal, case["challenge_ms"] / 1000) == case["c_targets"]
                and library._extract_s_at_as_of(ctrl) == case["s_targets"]
            ):
                raise ValueError(f"Raw capture mismatch for {cid}")
        pred = _predictions(trained)[cid]
        draws = _particles(pred, case["challenge_posture"])
        eig = pilot.select_maneuver_eig(
            draws,
            pred["diag_particles"],
            {"rate_rise": 0.03, "pressure_fall": 2.0},
            posture_at_as_of=case["posture_at_as_of"],
        )
        if (
            len(draws) != 64
            or eig["best_action"] != selected[cid]["action"]
            or eig["info_gains"][eig["best_action"]] != selected[cid]["eig"]
        ):
            raise ValueError(f"GP 19 ranking mismatch for {cid}")
        support = pilot.compute_support_diagnostics(pred["z300_particles"], kernel)
        messages = pilot.build_pilot_belief_messages(
            case,
            dataset["source_commit"],
            manifest["artifact_digest"],
            trained["kernel_digest"],
            manifest["model_hash"],
            manifest["packet_hashes_digest"],
            draws,
            pred["s_particles"],
            eig,
            support,
            bounds,
        )
        msg = messages["belief"]
        cases[cid] = {
            "rank": [
                {"action": r["id"], "kind": r["action_kind"], "eig": r["bits"], "utility": r["utility"]}
                for r in msg["gain_ranking"]
            ],
            "quantiles": {
                q["target"]: {k: q[k] for k in ("q05", "median", "q95")} for q in msg["headroom_quantiles"]
            },
            "support": support,
            "snapshotDigest": case["snapshot"]["snapshot_digest"],
        }
        if cid in TWINS:
            cases[cid]["cones"] = _cones(pilot, kernel, pred["z300_particles"], case)
    if check_raw:
        _verify_ablations(pilot, dataset, trained, report, cases)
        print("Raw captures, two RK4 rows and matched 270 s pool differences verified")
    return {
        "schema": pilot.SCHEMA_VERSION,
        "cases": cases,
        "source": {
            "path": str(ROOT),
            "sha256": digests,
            "driver": str(DRIVER),
            "driverSha256": hashlib.sha256(DRIVER.read_bytes()).hexdigest(),
            "evaluatorSha256": hashlib.sha256((TOOLS / "pilot_eval.py").read_bytes()).hexdigest(),
            "model": "GP 19 row 4 · 64 fp64 RK4 samples, m_300 = 0, 5 s flat pre-step",
            "axes": ["leg veins", "leg interstitium", "central veins"],
            "units": "mL change since the maneuver for each draw, rounded to 5 decimals",
            "times": "seconds after t = 305 s. Sit and tilt beyond 33 s have no paired teacher capture.",
            "headroom": "Row 2 · early (0–30 s) rate rise and pressure fall, late (240–300 s) signed changes vs control",
            "eig": "Expected reduction in normalized C_t variance. Utility subtracts maneuver cost.",
            "rebuild": "python3 -I -B belief.py --rebuild",
        },
    }


def _main():
    if sys.argv[1:] not in (["--rebuild"], ["--verify"]):
        raise SystemExit(__doc__)
    verify = sys.argv[1] == "--verify"
    derived = _derive(verify)
    raw = json.dumps(derived, allow_nan=False, separators=(",", ":")).encode()
    if verify:
        if raw != CACHE.read_bytes():
            raise ValueError("Stored rankings or RK4 paths differ from a fresh rollout")
    else:
        CACHE.write_bytes(raw)
    data = belief()
    cases = list(data["cases"].values())
    errors = [abs(c["mean"][k] - c["truth"][k]) for c in cases for k in c["truth"]]
    if math.fsum(errors) / len(errors) != data["matrix"][1]["mae"]:
        raise ValueError("Belief × Direct held-out MAE mismatch")
    if math.fsum(c["floor"] for c in cases) / len(cases) != data["floor"]:
        raise ValueError("Two-step-cap floor mismatch")
    paired = [data["cases"][cid] for cid in TWINS]
    if len({(round(c["observed"]["pressure"] / 2), round(c["observed"]["bpm"])) for c in paired}) != 1:
        raise ValueError("Twin baseline mismatch at 2 mmHg / 1 bpm quantization")
    print(
        f"{'Verified' if verify else 'Stored'} {len(cases)} rankings, {len(cases) * 3} messages, "
        f"2 × 4 × 64 × {len(paired[0]['cones']['times'])} pool samples, {len(raw)} bytes"
    )
    print(f"SHA-256 {hashlib.sha256(raw).hexdigest()}  {CACHE.name}")


if __name__ == "__main__":
    _main()
