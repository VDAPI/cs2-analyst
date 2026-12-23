"""Model specs shared with the TypeScript scorer (src/lib/winprob/model.ts).

- gbdt: LightGBM's dump_model() flattened into per-tree arrays.
- logistic: intercept + weighted terms (a feature or a product of features),
  NaN filled per feature. The shipped prior (src/lib/winprob/prior-model.json)
  has this shape.

`score_spec` mirrors the TypeScript scorer, so the trainer evaluates exactly
what the app will run, and the parity test can compare both against
LightGBM's own predictions.
"""
from __future__ import annotations

from typing import Any, Sequence

import numpy as np

ZERO = 1e-35
MISSING = {"None": 0, "Zero": 1, "NaN": 2}


def booster_to_spec(booster: Any, features: Sequence[str]) -> dict:
    dump = booster.dump_model()
    names = dump.get("feature_names") or list(features)
    if list(names) != list(features):
        raise ValueError(f"feature order mismatch: {names} vs {features}")
    trees = []
    for info in dump["tree_info"]:
        trees.append(_flatten(info["tree_structure"]))
    return {"kind": "gbdt", "features": list(features), "trees": trees}


def _flatten(root: dict) -> dict:
    t = {"f": [], "t": [], "l": [], "r": [], "d": [], "m": [], "v": []}
    if "leaf_value" in root and "split_feature" not in root:
        t["v"].append(float(root["leaf_value"]))
        return t

    def visit(node: dict) -> int:
        if "split_feature" not in node:
            t["v"].append(float(node["leaf_value"]))
            return ~(len(t["v"]) - 1)
        if node.get("decision_type", "<=") != "<=":
            raise ValueError("categorical splits are not supported")
        i = len(t["f"])
        t["f"].append(int(node["split_feature"]))
        t["t"].append(float(node["threshold"]))
        t["d"].append(1 if node.get("default_left") else 0)
        t["m"].append(MISSING[node.get("missing_type", "None")])
        t["l"].append(0)
        t["r"].append(0)
        t["l"][i] = visit(node["left_child"])
        t["r"][i] = visit(node["right_child"])
        return i

    visit(root)
    return t


def _tree_values(tree: dict, X: np.ndarray) -> np.ndarray:
    """Leaf value of every row of X, all rows walked down the tree together."""
    v = np.asarray(tree["v"], float)
    if not tree["f"]:
        return np.full(len(X), v[0])
    f, t, l, r, d, m = (np.asarray(tree[k]) for k in ("f", "t", "l", "r", "d", "m"))
    out = np.zeros(len(X))
    rows, node = np.arange(len(X)), np.zeros(len(X), int)
    while len(rows):
        x, missing = X[rows, f[node]], m[node]
        nan = np.isnan(x)
        x = np.where(nan & (missing != 2), 0.0, x)
        is_missing = ((missing == 1) & (np.abs(x) <= ZERO)) | ((missing == 2) & nan)
        left = np.where(is_missing, d[node] == 1, x <= t[node])
        node = np.where(left, l[node], r[node])
        leaf = node < 0
        out[rows[leaf]] = v[~node[leaf]]
        rows, node = rows[~leaf], node[~leaf]
    return out


def term_matrix(X: np.ndarray, features: Sequence[str], terms: Sequence[dict], fill: dict[str, float]) -> np.ndarray:
    """Columns of a logistic spec's terms (products of NaN-filled features)."""
    index = {name: j for j, name in enumerate(features)}
    cols = []
    for term in terms:
        col = np.ones(len(X))
        for name in term["f"]:
            v = X[:, index[name]].copy()
            v[np.isnan(v)] = fill.get(name, 0.0)
            col = col * v
        cols.append(col)
    return np.column_stack(cols) if cols else np.zeros((len(X), 0))


def raw_scores(spec: dict, X: np.ndarray, features: Sequence[str]) -> np.ndarray:
    """Raw log-odds of P(T wins) for every row of X (columns named by `features`)."""
    index = {name: j for j, name in enumerate(features)}
    cols = [index.get(name) for name in spec["features"]]
    Xs = np.column_stack([X[:, c] if c is not None else np.full(len(X), np.nan) for c in cols]) if cols else X[:, :0]
    if spec["kind"] == "gbdt":
        return sum((_tree_values(tree, Xs) for tree in spec["trees"]), np.zeros(len(X)))
    if spec["kind"] == "logistic":
        T = term_matrix(Xs, spec["features"], spec["terms"], spec.get("fill", {}))
        w = np.array([term["w"] for term in spec["terms"]])
        return spec["intercept"] + (T @ w if len(w) else 0.0)
    raise ValueError(f"unknown model kind {spec['kind']}")


def predict(spec: dict, X: np.ndarray, features: Sequence[str]) -> np.ndarray:
    raw = raw_scores(spec, X, features)
    cal = spec.get("calibration")
    if cal:
        raw = cal["a"] * raw + cal["b"]
    p = 1.0 / (1.0 + np.exp(-raw))
    return np.clip(p, 0.001, 0.999)
