import json, os, numpy as np, sys
sys.path.insert(0, "/home/user/cs2-analyst/ml")
from cs2ml.export import raw_scores
prior = json.load(open("/home/user/cs2-analyst/src/lib/winprob/prior-model.json"))
ids = set(open("/tmp/ml-audit/test_ids.txt").read().split())
acc = {}
for f in os.listdir("/tmp/esta-snap"):
    d = json.load(open("/tmp/esta-snap/" + f))
    if d["matchId"] not in ids: continue
    fe = d["features"]; R = np.array([[np.nan if v is None else v for v in r] for r in d["rows"]], float)
    X = R[:, 3:]; y = R[:, 2]
    p = 1 / (1 + np.exp(-raw_scores(prior, X, fe)))
    ta = X[:, fe.index("t_alive")]; ca = X[:, fe.index("ct_alive")]; pl = X[:, fe.index("planted")]
    rn = R[:, 0]; _, inv, cnt = np.unique(rn, return_inverse=True, return_counts=True); w = 1 / cnt[inv]
    for key, m in (("1v1 przed", (ta == 1) & (ca == 1) & (pl == 0)), ("1v1 po", (ta == 1) & (ca == 1) & (pl == 1))):
        a = acc.setdefault(key, [0, 0, 0, 0]); a[0] += w[m].sum(); a[1] += (w * p)[m].sum(); a[2] += (w * y)[m].sum(); a[3] += m.sum()
for k, a in acc.items(): print(k, "pred T", round(a[1] / a[0], 3), "act T", round(a[2] / a[0], 3), "n", a[3])
