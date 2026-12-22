/* Dane przykładowe jednego meczu: Nocna Zmiana 9:13 Betonik, Mirage, start CT (6:6), potem T (3:7). */
const OPP='Betonik';
/* [runda, strona, zakup P/E/F/'' = pełny, wygrana, zagrywka T albo ustawienie CT A-mid-B] */
const RND=[[1,'CT','P',0,'2-1-2'],[2,'CT','F',0,'1-2-2'],[3,'CT','E',0,'2-1-2'],[4,'CT','',1,'2-1-2'],[5,'CT','',1,'2-1-2'],[6,'CT','',0,'1-2-2'],[7,'CT','',1,'2-1-2'],[8,'CT','',1,'2-1-2'],[9,'CT','',0,'2-1-2'],[10,'CT','',1,'1-2-2'],[11,'CT','',1,'2-1-2'],[12,'CT','',0,'1-1-3'],
[13,'T','P',1,'Rush B'],[14,'T','',1,'Exec B'],[15,'T','',0,'Split A'],[16,'T','',0,'Exec B'],[17,'T','E',0,'Rush A'],[18,'T','',1,'Exec B'],[19,'T','',0,'Split A'],[20,'T','F',0,'Rush B'],[21,'T','E',0,'Default'],[22,'T','',0,'Split A']];
const WHY=[['Pierwsza śmierć bez trade’u: Rampa A',[15,19,22]],['Oddana przewaga 5v4',[6,12,16]],['Pistolet CT i dwie rundy po nim',[1,2,3]]];
const REST=[9,17,20,21];
const PLAYS=[['Split A',[15,19,22]],['Exec B',[14,16,18]],['Rush B',[13,20]],['Rush A',[17]],['Default bez wejścia',[21]]];
const won=(n)=>RND[n-1][3];
const X=([x,y],{color='#FF4D6A',s=9,w=5,op=1}={})=>`<g opacity="${op}" stroke-linecap="round"><path d="M${x-s} ${y-s}L${x+s} ${y+s}M${x+s} ${y-s}L${x-s} ${y+s}" stroke="#08070D" stroke-width="${w+5}"/><path d="M${x-s} ${y-s}L${x+s} ${y+s}M${x+s} ${y-s}L${x-s} ${y+s}" stroke="${color}" stroke-width="${w}"/></g>`;
const shot=(a,b,{color='#FF4D6A',w=2.5}={})=>`<line x1="${a[0]}" y1="${a[1]}" x2="${b[0]}" y2="${b[1]}" stroke="${color}" stroke-width="${w}" stroke-dasharray="3 5" stroke-linecap="round"/>`;
const C4=([x,y],s=15,op=1)=>`<g opacity="${op}" transform="translate(${x},${y})"><rect x="${-s*1.25}" y="${-s*.8}" width="${s*2.5}" height="${s*1.6}" rx="5" fill="#FFC23D" stroke="#08070D" stroke-width="3"/><text text-anchor="middle" dy=".36em" font-family="Geist Mono" font-weight="700" font-size="${s}" fill="#08070D">C4</text></g>`;
const head=`<span class="row" style="gap:12px"><span class="t3" style="transform:rotate(180deg);display:inline-flex">${ic('right')}</span><img class="thumb" src="${KIT}de_mirage.webp"><span>vs ${OPP} <span class="mono bad" style="margin-left:6px">9:13</span></span></span>`;
const right=`<div class="seg"><b class="on">${TEAM.name}</b><b>${OPP}</b></div><span class="btn ico" title="CSV, druk, folder">${ic('dots')}</span><span class="btn cta">${ic('play')}Przegrane po kolei <span class="mono">13</span></span>`;
