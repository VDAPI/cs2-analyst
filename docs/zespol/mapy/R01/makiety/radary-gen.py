# Makiety mapy.radary: obrazy w stylu A (radary-<mapa>.webp) z public/maps/*_radar.png. python3 radary-gen.py [mapa…]
# Potrzebne: opencv-python-headless, numpy.
import sys;sys.path.insert(0,'~/.cache/radary-py')  # opencv+numpy: pip install --target tam
import cv2,numpy as np,json,os
SRC='/home/user/cs2-analyst/public/maps/';OUT='/home/user/cs2-analyst/docs/zespol/mapy/R01/makiety/'
S=2  # skala wyjscia
def blur(a,s): return cv2.GaussianBlur(a,(0,0),s)
def load(m):
    a=cv2.imread(SRC+m+'_radar.png',cv2.IMREAD_UNCHANGED).astype(np.float32)
    al=a[...,3]/255;al[:3]=0;al[-3:]=0;al[:,:3]=0;al[:,-3:]=0
    # odpryski (szum alfy) precz
    n,l,st,_=cv2.connectedComponentsWithStats((al>.15).astype(np.uint8));keep=np.isin(l,[i for i in range(1,n) if st[i,4]>=60]);al=al*keep
    return a[...,:3],al
def style(m,lower=False):
    bgr,al=load(m)
    L=(bgr@np.array([.0722,.7152,.2126],np.float32))/255
    if lower: # tresc pietra = jasne piksele; reszta to przyciemniony gorny poziom
        core=((bgr.max(-1)/255*al if 'vertigo' in m else L*al)>PROG.get(m,.24)).astype(np.uint8);core=cv2.morphologyEx(core,cv2.MORPH_CLOSE,np.ones((7,7)));core=cv2.morphologyEx(core,cv2.MORPH_OPEN,np.ones((5,5)))
        n,l,st,_=cv2.connectedComponentsWithStats(core);core=np.isin(l,[i for i in range(1,n) if st[i,4]>=400]).astype(np.float32)
        ghost=al;al=np.minimum(al if al.max()<=0 else np.maximum(al,core),core)
    # detal = luminancja minus rozmyte tlo (liczone tylko w srodku mapy), kontrast znormalizowany na mape
    w=blur(al,14)+1e-4;bg=blur(L*al,14)/w;d=(L-bg)*(al>.5);sd=d[al>.5].std()+1e-4;d=np.clip(d/sd,-2.2,2.2)
    H=1024*S;up=lambda x,i=cv2.INTER_CUBIC:cv2.resize(x,(H,H),interpolation=i)
    A=np.clip(up(al.astype(np.float32)),0,1);A=np.clip((blur(A,1.6)-.5)*2.2+.5,0,1)   # wygladzona, ostra krawedz
    D=blur(up(d.astype(np.float32)),.8)
    dist=cv2.distanceTransform((A>.5).astype(np.uint8),cv2.DIST_L2,5)
    edge=np.clip(1-np.abs(dist-2.0)/2.0,0,1)          # obrys ~1.5 px na 1024
    floor=np.array([0x3d,0x22,0x27],np.float32)      # BGR, miedzy surface-3 a surface-4
    hi=np.array([0xa8,0x83,0x8a],np.float32);lo=np.array([0x19,0x0e,0x10],np.float32);line=np.array([0xee,0xb0,0xbe],np.float32)
    t=np.clip(D/2.2,-1,1)[...,None]
    c=np.where(t>0,floor+(hi-floor)*t*.55,floor+(lo-floor)*-t*.75)
    c=c*(1-edge[...,None]*.8)+line*edge[...,None]*.8
    o=np.dstack([np.clip(c,0,255),A*255]).astype(np.uint8);o[A<=0]=0
    return o
PROG={'de_vertigo_lower':.17}  # prog jasnosci tresci dolu, dobrany recznie na mape
MALE={'de_vertigo','de_vertigo_lower','de_train','de_train_lower'}  # na makiecie tylko miniatury
maps=['de_mirage','de_nuke','de_ancient','de_anubis','de_cache','de_dust2','de_inferno','de_nuke_lower',*sorted(MALE)]
if __name__=='__main__':
    for m in sys.argv[1:] or maps:
        o=style(m,'lower' in m);o=cv2.resize(o,(1024,1024),interpolation=cv2.INTER_AREA) if m in MALE else o;f=OUT+f'radary-{m[3:]}.webp';cv2.imwrite(f,o,[cv2.IMWRITE_WEBP_QUALITY,72]);print(m,os.path.getsize(f)//1024,'kB')
