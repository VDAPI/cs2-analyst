"""Fit the shipped win-probability models on the ESTA pro dataset.

    python ml/fit_prior_esta.py <snapshot dir>            # check on held-out matches, then write both models
    python ml/fit_prior_esta.py <snapshot dir> --check    # only the check

Writes src/lib/winprob/prior-model.json (trees, what the app scores with) and
check-model.json (logistic, the second opinion a finding's cost must agree with).

ESTA ("Esports Trajectories and Actions", Xenopoulos et al., github.com/pnxenopoulos/esta,
CC BY-SA 4.0) holds 1,558 parsed pro CS:GO demos (2021-22). The round rules the
model sees are the same in CS2 (1:55 clock, 40 s bomb, 5/10 s defuse). Once the app
has enough CS2 pro demos of its own, the trainer replaces the trees (its model must
beat them on those demos).

The snapshot dir holds one JSON per match, {matchId, version, features, rows},
built with the app's own feature code (src/lib/winprob/features.ts):

    python ml/esta/to_wp.py <esta .json.xz dir> <WpMatch dir>
    npx tsx --tsconfig tsconfig.json scripts/esta-snapshots.ts <WpMatch dir> <snapshot dir>

Both models only see terms that mean the same in both games: players alive, HP, armour,
money in equipment, clock, bomb, how fresh the last death is, and how far the players are from the bomb or the sites
(the last only in the trees). Weapon and utility counts changed in CS2, so they are
left out; on held-out matches they add next to nothing. TEST_MATCHES matches are held out; the trees ship only when they beat the
logistic model overall and in 1v1, and are nowhere worse calibrated by more than
MAX_WORSE, and the results confirm what a kill does to the chance. The final fits use every match.
"""
from __future__ import annotations

import json
import os
import sys
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
from cs2ml import train as T  # noqa: E402
from cs2ml.data import Dataset, MatchRows, build_dataset  # noqa: E402
from cs2ml.export import predict, term_matrix  # noqa: E402

TEST_MATCHES = 308
MAX_WORSE = 0.01
# A kill's change of chance is what a mistake costs in the app: the results must confirm it to within 10%.
MAX_KILL_ERROR = 0.1

# The logistic model's terms: a feature, or a product of features. Kept monotone where a
# revived player must help their side (checked by npm run test:winprob).
TERMS = [
    ["alive_log_ratio"],
    ["alive_diff"],
    ["t_hp"],
    ["ct_hp"],
    ["t_alive"],
    ["ct_alive"],
    ["equip_avg_diff"],
    # Equipment decides most at the start of the round, before anyone has died.
    ["equip_avg_diff", "time_left"],
    ["planted"],
    ["planted", "alive_log_ratio"],
    ["defuse_margin"],
    ["defuse_short"],
    ["defusing"],
    ["time_pressure"],
    ["time_pressure", "time_pressure"],
    ["time_pressure", "alive_log_ratio"],
    # A death that may still be traded is worth less than one that was not.
    ["t_fresh_loss"],
    ["ct_fresh_loss"],
]
# NaN fill: no defuse race before the plant.
FILL = {"defuse_margin": 0}
FEATURES = [
    "t_alive", "ct_alive", "alive_diff", "alive_log_ratio", "t_hp", "ct_hp", "equip_avg_diff",
    "time_left", "planted", "time_pressure", "defuse_margin", "defuse_short", "defusing",
    "t_equip", "ct_equip", "t_armor", "ct_armor", "ct_bomb_dist", "t_bomb_dist", "t_site_dist", "ct_site_dist",
    "t_fresh_loss", "ct_fresh_loss",
]

SOURCES = [
    "Fitted on ESTA (Esports Trajectories and Actions): {matches} pro CS:GO matches, {rounds} rounds, 2021-22 "
    "(P. Xenopoulos, C. Silva et al., github.com/pnxenopoulos/esta, CC BY-SA 4.0); same round rules as CS2",
    "Held-out check ({test} matches): log loss {logloss}, AUC {auc}, calibration error {ece}; 1v1 calibration error {duel}; change of chance at a kill confirmed by results: {kills}",
    "Replaced by a model trained on CS2 pro demos once one beats it on them",
    "Model form and validation: Xenopoulos, Doraiswamy, Silva, 'Valuing Player Actions in CS:GO' (arXiv 2011.01324)",
]


def load_match(path: str) -> MatchRows:
    with open(path, encoding="utf-8") as fh:
        d = json.load(fh)
    keep = [d["features"].index(f) for f in FEATURES]
    rows = np.array([[np.nan if v is None else v for v in r] for r in d["rows"]], dtype=np.float64)
    return MatchRows(d["matchId"], FEATURES, np.hstack([rows[:, :3], rows[:, [3 + k for k in keep]]]).tolist(), True, int(d["version"]))


def load(dir_: str) -> list[MatchRows]:
    files = [os.path.join(dir_, f) for f in sorted(os.listdir(dir_))]
    with ProcessPoolExecutor() as ex:
        return list(ex.map(load_match, files, chunksize=16))


def situations(ds: Dataset) -> dict[str, np.ndarray]:
    """The situations the app checks apart (src/lib/winprob/reliability.ts), as row masks."""
    c = {f: ds.X[:, i] for i, f in enumerate(ds.features)}
    t, ct = c["t_alive"], c["ct_alive"]
    # A side with nobody alive has no equipment to compare (NaN: never an eco).
    te, ce = c["t_equip"] / np.where(t > 0, t, np.nan), c["ct_equip"] / np.where(ct > 0, ct, np.nan)
    planted = c["planted"] == 1
    return {
        "1v1": (t == 1) & (ct == 1),
        "5v5": (t == 5) & (ct == 5),
        "eco": (np.minimum(te, ce) < 2) & (np.maximum(te, ce) >= 3.5),
        "post_plant": planted,
        "before_plant": ~planted,
        "1v1_post_plant": (t == 1) & (ct == 1) & planted,
    }


def fit_logistic(ds: Dataset) -> dict:
    """Weighted logistic regression (every round weighs 1) on the terms; almost no regularisation."""
    from sklearn.linear_model import LogisticRegression

    idx = np.arange(len(ds.y))
    M = term_matrix(ds.X, ds.features, [{"f": t} for t in TERMS], FILL)
    mean, scale = M.mean(axis=0), M.std(axis=0)
    scale[scale == 0] = 1.0
    clf = LogisticRegression(C=100.0, max_iter=5000)
    clf.fit((M - mean) / scale, ds.y, sample_weight=T.unit_weights(ds, idx))
    w = clf.coef_[0] / scale
    return {
        "kind": "logistic",
        "features": sorted({name for t in TERMS for name in t}),
        "intercept": round(float(clf.intercept_[0] - (w * mean).sum()), 5),
        "terms": [{"f": t, "w": round(float(wi), 5)} for t, wi in zip(TERMS, w)],
        "fill": FILL,
    }


def fit_trees(ds: Dataset) -> dict:
    """The trainer's constrained LightGBM, numbers rounded to keep the file small."""
    # 1,500 matches carry finer trees than the trainer's 50; chosen on matches inside the training part.
    T.LGBM_PARAMS.update(num_threads=os.cpu_count() or 2, num_leaves=31, min_data_in_leaf=1000)
    spec = T.fit_lgbm(True)(ds, np.arange(len(ds.y)))
    spec.pop("_booster")
    for tree in spec["trees"]:
        tree["t"] = [float(f"{v:.6g}") for v in tree["t"]]
        tree["v"] = [float(f"{v:.4g}") for v in tree["v"]]
    return spec


def kill_slope(ds: Dataset, p: np.ndarray) -> float:
    """How much of the model's jump at a kill the results confirm: 1 = all of it, below 1 = jumps too big."""
    alive = ds.X[:, ds.features.index("t_alive")] * 10 + ds.X[:, ds.features.index("ct_alive")]
    kill = np.flatnonzero((ds.rounds[1:] == ds.rounds[:-1]) & (alive[1:] != alive[:-1])) + 1
    jump = p[kill] - p[kill - 1]
    return float((jump * (ds.y[kill] - p[kill - 1])).sum() / (jump * jump).sum())


def check(test: Dataset, specs: dict[str, dict]) -> dict[str, dict]:
    """Held-out metrics per model: overall and in every situation."""
    out: dict[str, dict] = {}
    masks = {"all": np.ones(len(test.y), bool), **situations(test)}
    for name, spec in specs.items():
        p = predict(spec, test.X, test.features)
        out[name] = {s: T.metrics(test.y[m], p[m], test.weight[m]) for s, m in masks.items()}
        out[name]["kills"] = {"slope": round(kill_slope(test, p), 3)}
        print(f"{name}: kill slope {out[name]['kills']['slope']}")
    for s, m in masks.items():
        cells = "  ".join(f"{n}: ll {r[s]['logloss']:.4f} ece {100 * r[s]['ece']:.1f}pp" for n, r in out.items())
        print(f"{s:<15}{len(np.unique(test.rounds[m])):>6} rounds  {cells}")
    return out


def trees_ship(r: dict[str, dict]) -> bool:
    a, b = r["trees"], r["logistic"]
    # Log loss decides "better": on this many matches a few tenths of a pp of calibration error are noise.
    better = all(a[s]["logloss"] < b[s]["logloss"] for s in ("all", "1v1")) and a["1v1"]["ece"] < b["1v1"]["ece"]
    if abs(1 - a["kills"]["slope"]) > MAX_KILL_ERROR:
        return False
    return better and all(a[s]["ece"] <= b[s]["ece"] + MAX_WORSE for s in a if s != "kills")


def main() -> None:
    if len(sys.argv) < 2:
        print(__doc__)
        sys.exit(2)
    matches = load(sys.argv[1])
    order = np.random.default_rng(0).permutation(len(matches))
    test = build_dataset([matches[i] for i in order[:TEST_MATCHES]])
    train = build_dataset([matches[i] for i in order[TEST_MATCHES:]])
    print(f"train {train.n_matches} matches, test {test.n_matches}")
    report = check(test, {"logistic": fit_logistic(train), "trees": fit_trees(train)})
    if not trees_ship(report):
        raise SystemExit("the trees are not better everywhere they must be; nothing written")
    if "--check" in sys.argv:
        return

    full = build_dataset(matches)
    out = Path(__file__).resolve().parents[1] / "src/lib/winprob"
    for name, file, spec in (
        ("trees", "prior-model.json", fit_trees(full)),
        ("logistic", "check-model.json", fit_logistic(full)),
    ):
        held = report[name]["all"]
        spec["sources"] = [
            s.format(
                matches=full.n_matches, rounds=full.n_rounds, test=test.n_matches,
                logloss=held["logloss"], auc=held["auc"], ece=held["ece"], duel=report[name]["1v1"]["ece"],
                kills=report[name]["kills"]["slope"],
            )
            for s in SOURCES
        ]
        text = json.dumps(spec, separators=(",", ":")) if name == "trees" else json.dumps(spec, indent=2)
        (out / file).write_text(text + "\n", encoding="utf-8")
        print(f"{full.n_matches} matches, {full.n_rounds} rounds -> {file}")


if __name__ == "__main__":
    main()
