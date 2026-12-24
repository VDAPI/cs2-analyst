"""Wersja 1 i 2 modelu na wszystkich 1558 meczach ESTA, walidacja krzyżowa 5 × po meczach.
Każdy mecz ocenia model, który go nie widział.

    python docs/zespol/dzialy/ml/wersja-2/walidacja.py <katalog snapshotów> [liczba drzew v2]
"""
import os
import sys
from pathlib import Path

import lightgbm as lgb
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[5] / "ml"))
import fit_prior_esta as F  # noqa: E402
from cs2ml import train as T  # noqa: E402
from cs2ml.data import build_dataset  # noqa: E402

FRESH = ("t_fresh_loss", "ct_fresh_loss")
ds = build_dataset(F.load(sys.argv[1]))
fold = np.random.default_rng(3).permutation(ds.groups.max() + 1)[ds.groups] % 5
w = T.unit_weights(ds, np.arange(len(ds.y)))
col = {f: ds.X[:, i] for i, f in enumerate(ds.features)}
alive = col["t_alive"] * 10 + col["ct_alive"]
kill = np.flatnonzero((ds.rounds[1:] == ds.rounds[:-1]) & (alive[1:] != alive[:-1])) + 1
boot = np.random.default_rng(0).integers(0, ds.groups.max() + 1, (400, ds.groups.max() + 1))


def interval(num, den, g):
    n = ds.groups.max() + 1
    a, b = np.bincount(g, num, n), np.bincount(g, den, n)
    q = np.quantile(a[boot].sum(1) / b[boot].sum(1), [0.05, 0.95])
    return a.sum() / b.sum(), q[0], q[1]


def report(name, p):
    print(f"\n{name}")
    s = F.situations(ds)
    te = col["t_equip"] / np.maximum(col["t_alive"], 1) < col["ct_equip"] / np.maximum(col["ct_alive"], 1)
    s = {"all": np.ones(len(p), bool), **s, "eco T": s["eco"] & te, "eco CT": s["eco"] & ~te}
    jump, real = p[kill] - p[kill - 1], ds.y[kill] - p[kill - 1]
    for k, m in s.items():
        q = T.metrics(ds.y[m], p[m], ds.weight[m])
        b = interval((ds.weight * (p - ds.y))[m], ds.weight[m], ds.groups[m])
        line = f"{k:<15} ll {q['logloss']:.4f}  ece {100 * q['ece']:.1f}  nadwyżka T {100 * b[0]:+.1f} [{100 * b[1]:+.1f}, {100 * b[2]:+.1f}] pp"
        n = m[kill - 1]
        if n.sum() > 500:
            c = interval((jump * real)[n], (jump * jump)[n], ds.groups[kill[n]])
            line += f"  zabójstwo {c[0]:.3f} [{c[1]:.3f}, {c[2]:.3f}] n={n.sum()}"
        print(line)
    # Zabójstwo, po którym szansa rośnie stronie, która straciła gracza.
    dt = col["t_alive"][kill] - col["t_alive"][kill - 1]
    dc = col["ct_alive"][kill] - col["ct_alive"][kill - 1]
    one = (dt == 0) | (dc == 0)
    wrong = np.where(dt < 0, jump, -jump)[one]
    print(f"zły znak: {100 * (wrong > 0).mean():.2f}% zabójstw, o > 1 pp: {100 * (wrong > 0.01).mean():.2f}%", flush=True)


for name, use, extra, rounds in (
    ("wersja 1", [f for f in ds.features if f not in FRESH], {}, 276),
    ("wersja 2", list(ds.features), {"num_leaves": 31, "min_data_in_leaf": 1000}, int(sys.argv[2]) if len(sys.argv) > 2 else 280),
):
    X = ds.X[:, [ds.features.index(f) for f in use]]
    params = {**T.LGBM_PARAMS, **extra, "num_threads": os.cpu_count(), "monotone_constraints_method": "advanced",
              "monotone_constraints": [T.MONOTONE.get(f, 0) for f in use]}
    p = np.zeros(len(ds.y))
    for k in range(5):
        tr = fold != k
        p[~tr] = lgb.train(params, lgb.Dataset(X[tr], ds.y[tr], weight=w[tr]), rounds).predict(X[~tr])
    report(name, np.clip(p, 0.001, 0.999))
