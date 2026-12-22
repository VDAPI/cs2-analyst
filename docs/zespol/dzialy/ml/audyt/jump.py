import json,sys,numpy as np
sys.path.insert(0,"ml")
from cs2ml import train as T
from cs2ml.data import build_dataset
from cs2ml.export import raw_scores
import importlib.util
s=importlib.util.spec_from_file_location("fpe","ml/fit_prior_esta.py");f=importlib.util.module_from_spec(s);s.loader.exec_module(f)
ms=f.load("/tmp/esta-snap");ids=set(open('/tmp/ml-audit/test_ids.txt').read().split())
ds=build_dataset([m for m in ms if m.match_id in ids])
def pr(p): sp=json.load(open(p));return T.calibrated(raw_scores(sp,ds.X,ds.features),sp.get("calibration"))
P=pr("src/lib/winprob/prior-model.json");L=pr("/tmp/ml-audit/lgbm_250.json")
F=lambda n:ds.X[:,ds.features.index(n)]
ta,ca,pl,tl=F("t_alive"),F("ct_alive"),F("planted"),F("time_left")
R=np.asarray(ds.rounds);cut=np.r_[0,np.where(np.diff(R)!=0)[0]+1,len(R)]
print(len(cut)-1,ds.n_rounds)
def jumps(p,a,b):
    o=[]
    for i in range(a+1,b):
        if ta[i]!=ta[i-1] or ca[i]!=ca[i-1] or pl[i]!=pl[i-1]: o.append((abs(p[i]-p[i-1])*100,i))
    return sorted(o,reverse=True)
hit=agree=both=0;best=[]
for a,b in zip(cut[:-1],cut[1:]):
    j=jumps(P,a,b);k=jumps(L,a,b)
    ok=lambda j:len(j)>0 and (j[0][0]-(j[1][0] if len(j)>1 else 0))>=10
    if ok(j):
        hit+=1; agree+= (k[0][1]==j[0][1]); 
        if pl[a:b].max()==0 and 45<b-a<62 and len(j)>=5 and j[0][0]<45 and k[0][1]==j[0][1]: best.append((a,b,round(j[0][0]),round(j[1][0]),len(j)))
n=len(cut)-1
print("rounds",n,"share",hit/n,"same moment in trees",agree/hit);print(best[:12])
a,b,*_=max(best,key=lambda x:x[4]*3+x[2]-x[3])
t0=tl[a];ev=[x[1] for x in jumps(P,a,b)]
json.dump({"t":[float(t0-tl[i]) for i in range(a,b)],"p":[float(P[i]) for i in range(a,b)],"ev":[float(t0-tl[i]) for i in sorted(ev)],"top":float(t0-tl[ev[0]]),"start":float(115-t0)},open('/tmp/mock/round.json','w'))
print(a,b,tl[a],tl[b-1],ds.y[a],[round(x[0]) for x in jumps(P,a,b)])
