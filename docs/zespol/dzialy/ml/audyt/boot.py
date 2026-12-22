import json,sys,numpy as np
sys.path.insert(0,"/home/user/cs2-analyst/ml")
from cs2ml import train as T
from cs2ml.data import build_dataset
from cs2ml.export import raw_scores
import importlib.util
s=importlib.util.spec_from_file_location("fpe","/home/user/cs2-analyst/ml/fit_prior_esta.py");f=importlib.util.module_from_spec(s);s.loader.exec_module(f)
ms=f.load("/tmp/esta-snap");prior=json.load(open("src/lib/winprob/prior-model.json"))
ds=build_dataset(ms);p=T.calibrated(raw_scores(prior,ds.X,ds.features),None)
print([a for a in dir(ds) if a[0]!='_'])
g=np.asarray(ds.groups);ids=np.unique(g);idx={i:np.where(g==i)[0] for i in ids}
rng=np.random.default_rng(0)
def ece(i,w=None):return T.metrics(ds.y[i],p[i],ds.weight[i])["ece"]
for n in (5,10,20,50,100,200):
    v=[ece(np.concatenate([idx[k] for k in rng.choice(ids,n,replace=False)])) for _ in range(60)]
    print("matches",n,"ECE med",round(np.median(v),4),"p95",round(np.percentile(v,95),4))
F=lambda n:ds.X[:,ds.features.index(n)]
m=(F("t_alive")==1)&(F("ct_alive")==1)
for nm,mm in (("1v1",m),("1v1 plant",m&(F("planted")==1)),("1v1 pre",m&(F("planted")!=1))):
    w=ds.weight; gi=[np.where((g==k)&mm)[0] for k in ids];gi=[x for x in gi if len(x)]
    b=[]
    for _ in range(500):
        i=np.concatenate([gi[j] for j in rng.integers(0,len(gi),len(gi))]);b.append(np.average(p[i]-ds.y[i],weights=w[i]))
    i=np.concatenate(gi);print(nm,"matches",len(gi),"pred",np.average(p[i],weights=w[i]).round(3),"act",np.average(ds.y[i],weights=w[i]).round(3),"bias CI",np.percentile(b,[2.5,97.5]).round(3),"ece",ece(i))
