/* Dane przykładowe: Mirage, 4 mecze z mock/panel/dane.js (13:9, 9:13, 13:7, 13:5), 42 rundy CT. [zabójstwa, śmierci] z broni, per pozycja i gracz. */
const POS={A:[545,775],Stairs:[522,672],Jungle:[442,622],CT:[315,712],Con:[514,558],Window:[403,513],Short:[484,412],Market:[245,455],B:[245,320],Van:[182,198]};
const KD={
 A:{mako:[11,7],dzik:[12,8],hollow:[1,2],pietruch:[1,1]},
 Stairs:{mako:[5,6],dzik:[6,4],hollow:[1,1]},
 Jungle:{mako:[8,2],vexi:[1,1],dzik:[4,3],hollow:[5,6],pietruch:[1,1]},
 CT:{mako:[2,3],dzik:[3,4],pietruch:[1,2]},
 Con:{mako:[3,5],vexi:[1,1],dzik:[2,1],hollow:[10,3],pietruch:[2,8]},
 Window:{mako:[1,1],dzik:[1,2],hollow:[11,3],pietruch:[1,2]},
 Short:{mako:[1,2],vexi:[1,3],hollow:[3,11],pietruch:[5,4]},
 Market:{vexi:[6,5],hollow:[3,4],pietruch:[6,3]},
 B:{vexi:[11,8],dzik:[1,1],pietruch:[7,8]},
 Van:{vexi:[9,2],pietruch:[3,2]}};
/* najgorsza czerwona pozycja gracza (albo null) */
const worst=(p)=>Object.keys(KD).filter(k=>KD[k][p]&&verdict(KD[k][p])==='bad').sort((a,b)=>(KD[a][p][0]-KD[a][p][1])-(KD[b][p][0]-KD[b][p][1]))[0]||null;
/* Werdykt: ≥10 pojedynków i przedział Wilsona 90% nie obejmuje 50%. */
const MIN=10,Z=1.645;
const lo=(k,n)=>{const p=k/n;return(p+Z*Z/2/n-Z*Math.sqrt(p*(1-p)/n+Z*Z/4/n/n))/(1+Z*Z/n)};
const verdict=([k,d])=>{const n=k+d;return n<MIN?'few':lo(k,n)>.5?'good':lo(d,n)>.5?'bad':'even'};
const COL={good:'#3DF5A0',bad:'#FF4D6A',even:'#8E88A8',few:'#8E88A8'};
/* 14 pojedynków hollow na Short: [mecz, runda, wynik k/d, moja poz., poz. wroga, miejsce wroga] */
const D=[
 ['Team Orka',3,'d',[486,425],[668,428],'Top Mid'],['Team Orka',5,'k',[482,434],[682,440],'Top Mid'],['Team Orka',7,'d',[474,420],[735,432],'Top Mid'],['Team Orka',10,'d',[492,432],[566,478],'Mid'],
 ['Betonik',4,'d',[478,416],[700,436],'Top Mid'],['Betonik',8,'d',[470,428],[417,456],'Window'],['Betonik',9,'d',[488,434],[534,488],'Mid'],['Betonik',11,'k',[496,430],[596,466],'Mid'],
 ['Fala',2,'d',[480,430],[648,421],'Top Mid'],['Fala',5,'d',[472,434],[411,467],'Window'],['Fala',8,'d',[497,418],[722,421],'Top Mid'],['Fala',10,'k',[484,421],[655,434],'Top Mid'],
 ['Kometa',14,'d',[490,422],[741,416],'Top Mid'],['Kometa',17,'d',[498,434],[610,487],'Mid']];
const SCORE={'Team Orka':'13:9',Betonik:'9:13',Fala:'13:7',Kometa:'13:5'};
const ANG=['Top Mid','Mid','Window'].map(n=>{const r=D.filter(d=>d[5]===n);return[n,r.filter(d=>d[2]==='k').length,r.filter(d=>d[2]==='d').length]});
console.assert(ANG.reduce((s,a)=>s+a[1],0)===3&&ANG.reduce((s,a)=>s+a[2],0)===11,'suma katow');
const T=(x,y,t,s,c='#F3F0FF',a='middle',f='Geist')=>`<text x="${x}" y="${y}" text-anchor="${a}" font-family="${f}" font-weight="700" font-size="${s}" fill="${c}" stroke="#08070D" stroke-width="${s*.3}" paint-order="stroke">${t}</text>`;
/* Pojedynki wybranej pozycji: linie, kropka = wróg. */
const duels=(u)=>D.map(d=>{const c=d[2]==='k'?COL.good:COL.bad;return`<line x1="${d[3][0]}" y1="${d[3][1]}" x2="${d[4][0]}" y2="${d[4][1]}" stroke="${c}" stroke-width="${2.2*u}" opacity=".62"/>`}).join('')
 +D.map(d=>{const c=d[2]==='k'?COL.good:COL.bad;return`<circle cx="${d[4][0]}" cy="${d[4][1]}" r="${5*u}" fill="${c}" stroke="#08070D" stroke-width="${1.6*u}"/>`}).join('');
const sq=(k,d)=>`<span class="sq">${'<i class="k"></i>'.repeat(k)}${'<i></i>'.repeat(d)}</span>`;
const kd=([k,d])=>`<span class="mono kd"><b>${k}</b>:${d}</span>`;
const rounds=()=>`<div class="rh sm t3">Pojedynki w rundach</div><div class="rs">${Object.keys(SCORE).map(m=>`<div class="mr"><span><b>${m}</b> <span class="mono t3 sm">${SCORE[m]}</span></span><span class="row" style="gap:4px">${D.filter(d=>d[0]===m).map(d=>`<span class="rd ${d[2]==='k'?'good':'bad'}">${ic('play')}R${d[1]}</span>`).join('')}</span></div>`).join('')}</div>`;
const maps=`<div class="row maps" data-scroll>${[['Mirage',4],['Inferno',4],['Nuke',3],['Ancient',3],['Dust 2',1]].map(([m,n],i)=>`<span class="chip mp ${i?'':'on'}"><img src="${KIT}de_${m.toLowerCase().replace(' ','')}.webp">${m} <i class="mono t3">${n}</i></span>`).join('')}</div>`;
const HEAD=()=>`<div class="row wrap top">${SUBNAV('Pojedynki','CT')}<span class="sp"></span><span class="t3 sm mono">42 rundy CT</span></div>`;
const LEG=`<div class="leg"><span><i style="background:var(--good)"></i>wygrywa</span><span><i style="background:${COL.even}"></i>bez przewagi</span><span><i style="background:var(--mistake)"></i>przegrywa</span><span><i style="border:1.5px dashed ${COL.few}"></i>&lt; 10 prób</span><span><i style="width:6px;height:6px;background:var(--mistake)"></i>wróg</span><span class="info" title="Zabójstwa : śmierci od broni (bez granatów, bomby i kolegów). Kolor dopiero od 10 pojedynków i przy wyraźnej przewadze (przedział 90% nie obejmuje 50%).">i</span></div>`;
