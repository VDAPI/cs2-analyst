import json, os, sys
import numpy as np
sys.path.insert(0, "/home/user/cs2-analyst/ml")
from cs2ml import train as T
from cs2ml.data import MatchRows, build_dataset
from cs2ml.export import raw_scores
import importlib.util
spec_ = importlib.util.spec_from_file_location("fpe", "/home/user/cs2-analyst/ml/fit_prior_esta.py")
fpe = importlib.util.module_from_spec(spec_); spec_.loader.exec_module(fpe)

SNAP = "/tmp/esta-snap"; OUT = "/tmp/ml-audit"
matches = fpe.load(SNAP)
order = np.random.default_rng(1).permutation(len(matches))
test_m = [matches[i] for i in order[:150]]; train_m = [matches[i] for i in order[150:]]
open(f"{OUT}/test_ids.txt", "w").write("\n".join(m.match_id for m in test_m) + "\n")
test = build_dataset(test_m); train = build_dataset(train_m)
print("test", test.n_matches, test.n_rounds, len(test.y), "train", train.n_matches, train.n_rounds, len(train.y))
prior = json.load(open("/home/user/cs2-analyst/src/lib/winprob/prior-model.json"))

def pred(spec, ds):
    if "_booster" in spec: return T.calibrated(spec["_booster"].predict(ds.X, raw_score=True), None)
    return T.calibrated(raw_scores(spec, ds.X, ds.features), spec.get("calibration"))

refit = fpe.fit(train, np.arange(len(train.y)))
lgbm = T.fit_lgbm(True)(train, np.arange(len(train.y)))
P = {"prior": pred(prior, test), "logistic_250": pred(refit, test), "lgbm_250": pred(lgbm, test)}
res = {k: T.metrics(test.y, p, test.weight) for k, p in P.items()}
for k, v in res.items(): print(k, v)

# 5-fold group CV over all 400: logistic refit out-of-fold vs prior (in-sample) on same folds
full = build_dataset(matches)
folds = T.group_folds(full, 5)
allidx = np.arange(len(full.y)); cv = []
pp = T.calibrated(raw_scores(prior, full.X, full.features), None)
for f in folds:
    tr = np.setdiff1d(allidx, f)
    s = fpe.fit(full, tr)
    from cs2ml.export import term_matrix
    po = T.calibrated(raw_scores(s, full.X[f], full.features), None)
    cv.append((T.metrics(full.y[f], pp[f], full.weight[f])["logloss"], T.metrics(full.y[f], po, full.weight[f])["logloss"]))
cv = np.array(cv); print("cv prior/refit logloss per fold", cv.round(4).tolist())
res["cv"] = {"prior_mean": float(cv[:,0].mean()), "refit_mean": float(cv[:,1].mean()), "folds": cv.round(4).tolist()}
# baseline: constant base rate
base = np.average(test.y, weights=test.weight); res["const"] = T.metrics(test.y, np.full(len(test.y), base), test.weight)

F = {n: test.X[:, test.features.index(n)] for n in test.features}
ta, ca = F["t_alive"], F["ct_alive"]; planted = F["planted"] == 1; tl = F["time_left"]
tav = np.where(ta > 0, F["t_equip"] / np.maximum(ta, 1), 0); cav = np.where(ca > 0, F["ct_equip"] / np.maximum(ca, 1), 0)
cats = {
  "przed plantem": ~planted, "po plancie": planted,
  "5v5": (ta == 5) & (ca == 5), "przewaga T": ta > ca, "przewaga CT": ca > ta,
  "równo <5": (ta == ca) & (ta < 5),
  "1v1": (ta == 1) & (ca == 1), "clutch 1vX": ((ta == 1) & (ca >= 2)) | ((ca == 1) & (ta >= 2)),
  "pełny buy": (tav >= 3.5) & (cav >= 3.5), "eco T": (tav < 2) & (cav >= 3.5), "eco CT": (cav < 2) & (tav >= 3.5),
  "start (>75 s)": ~planted & (tl > 75), "środek (40–75 s)": ~planted & (tl > 40) & (tl <= 75), "koniec (<40 s)": ~planted & (tl <= 40),
}
sit = {}
for name, m in cats.items():
    w = test.weight[m]
    row = {"share": float(w.sum() / test.weight.sum()), "n": int(m.sum())}
    for k, p in P.items():
        mm = T.metrics(test.y[m], p[m], w); row[k] = mm
    row["actual"] = float(np.average(test.y[m], weights=w)); row["pred_prior"] = float(np.average(P["prior"][m], weights=w))
    sit[name] = row
    print(f"{name:18s} share {row['share']:.3f} prior ll {row['prior']['logloss']:.3f} ece {row['prior']['ece']:.3f} | log250 {row['logistic_250']['logloss']:.3f} | lgbm {row['lgbm_250']['logloss']:.3f} ece {row['lgbm_250']['ece']:.3f} | pred {row['pred_prior']:.3f} act {row['actual']:.3f}")
res["situations"] = sit
# calibration bins
bins = {}
for k in ("prior", "lgbm_250", "logistic_250"):
    p = P[k]; b = np.minimum((p * 10).astype(int), 9); out = []
    for i in range(10):
        m = b == i
        out.append({"pred": float(np.average(p[m], weights=test.weight[m])) if m.any() else None, "act": float(np.average(test.y[m], weights=test.weight[m])) if m.any() else None, "n": int(m.sum())})
    bins[k] = out
res["bins"] = bins
json.dump(res, open(f"{OUT}/eval.json", "w"), indent=1)
# export models for costs.ts
refit_spec = {k: v for k, v in refit.items()}; json.dump(refit_spec, open(f"{OUT}/logistic_250.json", "w"))
l = {k: v for k, v in lgbm.items() if k != "_booster"}; l["calibration"] = None; json.dump(l, open(f"{OUT}/lgbm_250.json", "w"))
print("done")
