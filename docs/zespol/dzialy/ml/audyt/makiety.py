import json,glob
e=json.load(open('/tmp/ml-audit/eval.json'))
def f(p): return 'file://'+glob.glob('/tmp/mock/x/*/package/files/'+p)[0]
css="".join(f"@font-face{{font-family:{n};src:url({f(q)});font-weight:{w};unicode-range:{u}}}" for n,p,w in [("CP","chakra-petch-%s-600-normal.woff2","600"),("GS","geist-%s-wght-normal.woff2","100 900"),("GM","geist-mono-%s-wght-normal.woff2","100 900")] for s,u in [("latin","U+0-FF,U+2000-22FF"),("latin-ext","U+100-2AF")] for q in [p%s])
css+="""*{box-sizing:border-box;margin:0}body{background:#08070D;color:#F3F0FF;font:23px/1.4 GS;width:640px}
#x{}.s{width:640px;padding:26px;background:#08070D}h1{font:600 32px/1.2 CP;margin-bottom:20px}h2{font:600 26px CP;margin-bottom:4px}
.g{display:grid;gap:16px}.v{background:#100E19;border:1px solid rgba(190,160,255,.14);border-radius:16px;padding:22px}
.v.r{border:2px solid #C6FF3D}.sub{color:#A79FC4;font-size:21px}.tag{float:right;background:#C6FF3D;color:#08070D;font:600 18px GS;border-radius:99px;padding:4px 11px}
.c{background:#181528;border-radius:14px;padding:16px;margin-top:12px;border:1px solid rgba(190,160,255,.12)}.m{font-family:GM}.lab{color:#A79FC4;font-size:20px;margin-top:14px}
.bad{color:#FF4D6A}.row{display:flex;justify-content:space-between;align-items:center;gap:8px}.b{border:1px solid rgba(190,160,255,.25);border-radius:10px;padding:8px 13px;font-size:20px;display:inline-block;margin:12px 6px 0 0}.i{border:1.5px solid #A79FC4;color:#A79FC4;border-radius:50%;width:22px;height:22px;display:inline-grid;place-items:center;font:600 13px GS}
table{width:100%;border-collapse:separate;border-spacing:0 10px;font-size:20px}th{color:#A79FC4;font-weight:500;text-align:left;font-size:17px;padding:0 14px}td{background:#100E19;padding:20px 14px;vertical-align:top}td:first-child{border-radius:12px 0 0 12px}td:last-child{border-radius:0 12px 12px 0}
.ok{color:#3DF5A0}.w{color:#FFB020}svg text{font-family:GS;fill:#F3F0FF}"""

def col(k,t,sub,body,rec=0): return f'<div class="v {"r" if rec else ""}">{"<span class=tag>polecam</span>" if rec else ""}<h2>{k}. {t}</h2><div class=sub>{sub}</div>{body}</div>'
sec=lambda i,t,b:f'<div class=s id={i}><h1>{t}</h1><div class=g>{b}</div></div>'
S=e['situations'];fm=lambda v:f"{v:.1f}".replace(".",",")
rows=[("wszystkie",e['prior']['ece'],e['lgbm_250']['ece'])]+[(n,S[k]['prior']['ece'],S[k]['lgbm_250']['ece']) for k,n in [("po plancie","po plancie"),("5v5","5 na 5"),("eco T","eco T"),("eco CT","eco CT"),("równo <5","4 na 4 i mniej"),("1v1","1 na 1")]]
h=""
for j,(n,p,l) in enumerate(rows):
  y=6+j*76;p*=100;l*=100;c="#FF4D6A" if n=="1 na 1" else "#9B6BFF"
  h+=f'<text x=168 y={y+34} text-anchor=end font-size=22 {"font-weight=700" if j==0 else ""}>{n}</text>'
  for v,yy,cc in ((p,y,c),(l,y+27,"#C6FF3D")): h+=f'<rect x=180 y={yy} width={v*24} height=24 rx=4 fill="{cc}"/><text x={188+v*24} y={yy+20} font-size=21 style="font-family:GM">{fm(v)}</text>'
model=sec('model','Średni błąd ogółem 1 pp, w 1 na 1 aż 12,5 pp',f'<div class=v><div style="margin-bottom:14px"><span style="color:#9B6BFF">■</span> dziś &nbsp; <span style="color:#C6FF3D">■</span> próbny nowy model</div><svg width=540 height=536>{h}</svg><div class=sub>Średni błąd w pp, 150 meczów pro CS:GO</div><div class=w style="margin-top:6px"><b>CS2 i gracze FACEIT: niezmierzone</b></div></div>'+col("A","Zostawić i czekać na CS2","Błąd w 1 na 1 zostaje.","")+col("B","Nowy model na CS:GO","Wchodzi, jeśli jest lepszy ogółem i w 1 na 1.","",1))
def src(k,n,wolno,cw,ile,po,r=0,cp="ok"): return col(k,n,"",f'<div style="display:grid;grid-template-columns:120px 1fr;gap:6px 12px;margin-top:8px"><span class=sub>Czy wolno</span><span class={cw}>{wolno}</span><span class=sub>Ile</span><span>{ile}</span><span class=sub>Do czego</span><span class={cp}>{po}</span></div>',r)
dane=sec('dane','Skąd wziąć mecze CS2',src("A","Dema drużyn i graczy","po zmianie regulaminu","w","potrzeba 50 na test, potem więcej","test i nauka modelu",1)+src("B","Dema pro od Ciebie","własne albo od organizatora, nie z HLTV","w","50 dem od Ciebie","test na pro, „co zrobiłby pro”",1)+src("C","Zostać przy CS:GO","tak, już używamy","ok","1558 meczów","dobry start, ale nie sprawdzi CS2",0,"w")+src("D","Gotowe zbiory z sieci","nie: HLTV albo zakaz komercji","bad","tysiące","odpada",0,"bad"))
def fc(chip,extra="",btn=""): return f'<div class=c><div class=row><span><b class=m>R4</b> <span class=m style="color:#A79FC4">0:29</span></span>{chip}</div><p style="margin-top:8px">Brak trade’u: zabójca kolegi przeżył.</p>{extra}<p style="margin-top:10px;background:rgba(155,107,255,.18);border-radius:10px;padding:9px 12px;font-size:20px"><b style="color:#9B6BFF">Rada:</b> wyjdź na zabójcę od razu.</p><span class=b>Podgląd 2D</span>{btn}</div>'
big=lambda t:f'<b class="m bad" style="font-size:28px">{t}</b>'
sev='<span class=bad>Poważny błąd</span>'
num=lambda t,x='':f'<p style="margin-top:4px">{big(t)} <span class=sub>szansy na rundę</span>{x}</p>'
koszt=sec('koszt','Koszt błędu na karcie',col("A","Przybliżenie od razu","Liczba, zanim sprawdzimy ją na CS2.",fc(sev,num("≈ −18 pp")))+col("B","Najpierw test na CS2","",'<p class=lab>Do testu: bez liczby</p>'+fc(sev)+'<p class=lab>Po teście: liczba tam, gdzie model przeszedł</p>'+fc(sev,num("−18 pp"," <span class=i>i</span>")),1)+col("C","Bez liczby na stałe","Zostaje sama waga błędu.",""))
rd=json.load(open('/tmp/mock/round.json'));T1=rd['t'][-1];XX=lambda t:t/T1*335
pth="M"+" L".join(f"{XX(t):.1f},{90*p:.1f}" for t,p in zip(rd['t'],rd['p']))
K=[XX(t)-2 for t in rd['ev']];TOP=XX(rd['top']);tp=90*[p for t,p in zip(rd['t'],rd['p']) if t==rd['top']][0]
i8=min(range(len(rd['t'])),key=lambda q:abs(rd['t'][q]-8));p8=round(rd['p'][i8]*100);mmss=lambda t:f"0:{int(t):02d}"
ticks="".join(f'<rect x={x} y=98 width=4 height=13 fill="#FF4D6A"/>' for x in K)
axis='<div class="row m" style="color:#A79FC4;font-size:19px"><span>0:00</span><span>'+mmss(T1)+'</span></div>'
def strip(top,mark=""): return f'<div class=c>{top}<svg width=506 height=170 viewBox="0 0 335 112"><rect width=335 height=90 rx=8 fill="#100E19"/><path d="{pth} L335,90 L0,90Z" fill="#5AA9FF" opacity=.3 /><path d="{pth} L335,0 L0,0Z" fill="#FFC23D" opacity=.18 /><path d="{pth}" fill=none stroke="#F3F0FF" stroke-width=2 />{mark}{ticks}</svg>{axis}</div>'
wyk=sec('wykres','Wykres szansy w replayu',col("A","Procenty jak dziś","Dokładna liczba z modelu bez testu na CS2.",strip('<div class="row m" style="margin-bottom:8px"><span style="color:#5AA9FF">CT '+str(100-p8)+'%</span><span style="color:#FFC23D">T '+str(p8)+'%</span></div>','<rect x='+str(XX(8))+' y=0 width=2.5 height=90 fill="#F3F0FF"/>'))+col("B","Sam przełom, bez procentów","Ok. 4 rundy z 24: gdy jeden zwrot jest wyraźnie największy.",strip('<div style="margin-bottom:8px"><span style="color:#5AA9FF">■</span> CT &nbsp;<span style="color:#FFC23D">■</span> T &nbsp;<span class=sub>szansa ≈</span></div>',f'<rect x={TOP-10} y=0 width=20 height=90 fill="#C6FF3D" opacity=.22 /><circle cx={TOP} cy={tp} r=6 fill="#C6FF3D"/>')+'<p style="margin-top:12px"><span style="color:#C6FF3D">●</span> Przełom <span class=m>'+mmss(rd['top'])+'</span> ▸</p>',1)+col("C","Bez wykresu","Sama oś z zabójstwami.",f'<div class=c><svg width=506 height=46 viewBox="0 0 335 30"><rect y=20 width=335 height=5 rx=2 fill="#2A2342"/>'+"".join(f'<rect x={x} y=3 width=4 height=12 fill="#FF4D6A"/>' for x in K)+'</svg></div>'))
pb='<span class=b style="color:#C6FF3D">Co zrobiłby pro?</span>'
ps=lambda t:f'<div class=c style="background:#08070D">{t}</div>'
pro=sec('pro','„Co zrobiłby pro?”',col("A","Zawsze widoczny","Bez dem pro klik pokazuje pustkę.",fc(sev,"",pb)+ps('<span class=sub>Brak dem pro z tej mapy.</span>'))+col("B","Gdy ma odpowiedź","Najpierw sprawdzimy go na 50 demach pro.",'<p class=lab>Z danymi (przykład)</p>'+fc(sev,"",pb)+ps('<div class=row><span>Podszedł do rywala</span><b class=m>7 z 10</b></div><div class=row style="margin-top:8px"><span>Został na pozycji <b style="color:#9B6BFF">ty</b></span><b class=m>3 z 10</b></div><p class=sub style="margin-top:8px">10 rund z 4 meczów pro</p><span class=b>Klip pro</span>'),1)+col("C","Usunąć na stałe","Raport bez porównania z pro.",""))
tile=lambda n,v,c:f'<div class=c style="flex:1;margin:0"><div style="font:600 18px CP;color:#A79FC4">{n}</div><b class=m style="font-size:30px;color:{c}">{v}</b></div>'
tl=lambda x:'<div style="display:flex;gap:12px;margin-top:12px">'+x+'</div>'
kafle=sec('kafle','Suma kosztów w raporcie',col("A","Zostawić jak dziś","Dodaje szanse z różnych rund, więc wynik nic nie znaczy.",tl(tile("KOSZT BŁĘDÓW","−71,9 pp","#FF4D6A")+tile("RUNDY Z BŁĘDEM","15","#F3F0FF")))+col("B","Usunąć sumę","Zostaje liczba rund, w których był błąd.",tl(tile("RUNDY Z BŁĘDEM","15","#F3F0FF")),1))
open('m.html','w').write('<!doctype html><meta charset=utf8><style>'+css+'</style>'+model+dane+koszt+wyk+pro+kafle)
