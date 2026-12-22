# Makieta radary-b: kontury map do radary-wektor.js. python3 radary-gen-wektor.py (korzysta z radary-gen.py)
import os,runpy;globals().update(runpy.run_path(os.path.join(os.path.dirname(os.path.abspath(__file__)),'radary-gen.py')))
import gzip
def paths(mask,eps,mina):
    cs,_=cv2.findContours(mask.astype(np.uint8),cv2.RETR_CCOMP,cv2.CHAIN_APPROX_NONE);o=''
    for c in cs:
        if cv2.contourArea(c)<mina: continue
        p=cv2.approxPolyDP(c,eps,True)[:,0,:]/K
        if len(p)<3: continue
        q=np.round(p*10).astype(int);o+='M'+f'{q[0][0]/10:g} {q[0][1]/10:g}'
        pr=q[0]
        for a in q[1:]: d=a-pr;o+=f'l{d[0]/10:g} {d[1]/10:g}'.replace(' -','-').replace('0.','.') if 0 else f'l{d[0]/10:g} {d[1]/10:g}';pr=a
        o+='z'
    return o
K=4
R={}
for m in ['de_mirage','de_nuke','de_nuke_lower','de_ancient','de_anubis','de_cache','de_dust2','de_inferno']:
    bgr,al=load(m);L=(bgr@np.array([.0722,.7152,.2126],np.float32))/255
    if 'lower' in m:
        core=((L*al)>.24).astype(np.uint8);core=cv2.morphologyEx(core,cv2.MORPH_CLOSE,np.ones((7,7)));core=cv2.morphologyEx(core,cv2.MORPH_OPEN,np.ones((5,5)))
        n,l,st,_=cv2.connectedComponentsWithStats(core);al=np.isin(l,[i for i in range(1,n) if st[i,4]>=400]).astype(np.float32)
    w=blur(al,14)+1e-4;d=(L-blur(L*al,14)/w)*(al>.5);d=d/(d[al>.5].std()+1e-4)
    up=lambda x:cv2.resize(x.astype(np.float32),(1024*K,)*2,interpolation=cv2.INTER_CUBIC)
    A=blur(up(al),3)>.5;D=blur(up(d),2.5)
    R[m]={'f':paths(A,3,400),'h':paths((D>1.35)&A,3,500),'d':paths((blur(up(d),9)<-1.0)&A,4,2500)}
    j=json.dumps(R[m]);print(m,len(j)//1024,'kB gz',round(len(gzip.compress(j.encode()))/1024,1),'pts',j.count('l'))
open(OUT+'radary-wektor.js','w').write('window.WEKTOR='+json.dumps({k:R[k] for k in ['de_mirage','de_nuke','de_nuke_lower']})+';')
