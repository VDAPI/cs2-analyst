import json, numpy as np
d = json.load(open("/tmp/ml-audit/costs.json"))
d = [r for r in d if not r["teamkill"] and r["prior"] is not None]
print("kills", len(d))
def cat(r):
    o, e, s, pl = r["own"], r["enemy"], r["side"], r["planted"]
    if r["first"] and o == 5 and e == 5: return f"entry {s} (5v5)"
    if pl: return f"po plancie {s}"
    if o == 1 and e == 1: return "1v1"
    if o == 2 and e == 1: return "2v1"
    if o >= 4 and e == 1: return "4-5v1"
    if o == 1 and e >= 2: return "1vX"
    return None
cats = {}
for r in d:
    c = cat(r)
    if c: cats.setdefault(c, []).append(r)
res = {}
for c in ["entry T (5v5)", "entry CT (5v5)", "2v1", "1v1", "4-5v1", "1vX", "po plancie T", "po plancie CT"]:
    rs = cats.get(c, [])
    a = {m: np.array([-r[m] for r in rs if r[m] is not None]) for m in ("prior", "lgbm_250", "logistic_250")}
    res[c] = {m: v.tolist() for m, v in a.items()}
    print(f"{c:16s} n={len(rs):5d} prior med {np.median(a['prior']):5.1f} p10 {np.percentile(a['prior'],10):5.1f} p90 {np.percentile(a['prior'],90):5.1f} | lgbm med {np.median(a['lgbm_250']):5.1f} p90 {np.percentile(a['lgbm_250'],90):5.1f} | log250 med {np.median(a['logistic_250']):5.1f}")
json.dump(res, open("/tmp/ml-audit/costs_cats.json", "w"))
for m in ("prior", "lgbm_250"):
    v = np.array([-r[m] for r in d if r[m] is not None])
    print(m, "all median", np.median(v).round(1), "mean", v.mean().round(1), "<0.5pp", (v < 0.5).mean().round(3), ">40", (v > 40).mean().round(4), ">60", (v > 60).mean().round(4), "max", v.max())
p = np.array([r["prior"] for r in d]); l = np.array([r["lgbm_250"] for r in d])
print("corr prior/lgbm", np.corrcoef(p, l)[0,1].round(3), "|diff|>5pp", (abs(p-l) > 5).mean().round(3))
# zero-cost cases
z = [r for r in d if -r["prior"] < 0.5]
from collections import Counter
print("zero cases by (side,own,enemy,planted)", Counter((r["side"], r["own"], r["enemy"], r["planted"]) for r in z).most_common(8))
big = sorted(d, key=lambda r: r["prior"])[:8]
for r in big: print("BIG", {k: r[k] for k in ("match","map","round","side","own","enemy","planted","t","winner","reason","prior","prior_before","lgbm_250")})
