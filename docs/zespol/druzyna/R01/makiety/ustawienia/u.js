/* Dane przykładowe: Team Orka, Mirage, 4 dema, 46 rund CT (pełny zakup 28). */
const N={lumen:1,szarpak:2,bzyk:3,kefir:4,ostry:5};
/* powtarzalny rozrzut kropek; r=[dx,dy] mieści się w pomieszczeniu */
let sd=7;const rnd=()=>{sd=(sd*16807)%2147483647;return sd/2147483647*2-1};
const cloud=(p,n,r)=>Array.from({length:n},()=>[p[0]+rnd()*r[0],p[1]+rnd()*r[1]]);
/* miejsca CT w px radaru: [punkt, rozrzut] */
const S={win:[[409,505],[11,40]],con:[[516,560],[10,34]],jng:[[452,625],[38,12]],tick:[[470,822],[20,9]],trip:[[545,772],[22,16]],fire:[[606,752],[10,26]],van:[[212,208],[8,8]],bench:[[178,285],[20,22]],mark:[[235,360],[45,16]],apex:[[290,235],[24,14]],short:[[475,345],[14,38]]};
const SETUPS=[
 {n:'2 A · Con · Window · B',c:11,w:7,p:[['lumen','tick',10],['szarpak','trip',11],['bzyk','con',10],['kefir','win',10],['ostry','bench',11]]},
 {n:'A · Con · Window · Short · B',c:8,w:5,p:[['lumen','trip',7],['szarpak','con',5],['kefir','win',7],['bzyk','short',5],['ostry','bench',7]]},
 {n:'2 A · Window · 2 B',c:5,w:2,p:[['lumen','tick',5],['szarpak','fire',5],['kefir','win',5],['ostry','van',5],['bzyk','mark',5]]},
 {n:'3 A · Window · B',c:2,w:2,p:[['lumen','tick',2],['szarpak','trip',2],['bzyk','fire',2],['kefir','win',2],['ostry','bench',2]]},
 {n:'A · Con · 3 B',c:2,w:0,p:[['lumen','trip',2],['kefir','con',2],['ostry','van',2],['szarpak','apex',2],['bzyk','mark',2]]}];
const CTB='#5AA9FF';
const dots=(k,n,op=.5)=>cloud(S[k][0],n,S[k][1]).map(([x,y])=>`<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="5" fill="${CTB}" opacity="${op}"/>`).join('');
/* mini-radar ustawienia: same kropki */
const mini=(s)=>`<svg class="mini" viewBox="100 140 720 740"><image href="${KIT}mirage.webp" width="1024" height="1024" opacity=".55"/>${s.p.map(p=>`<circle cx="${S[p[1]][0][0]}" cy="${S[p[1]][0][1]}" r="38" fill="${CTB}" stroke="#08070D" stroke-width="10"/>`).join('')}</svg>`;
const res=(w,c)=>c>=8?`${Math.round(w/c*100)}%`:`${w}/${c}`;
const bar1=(on)=>`<div class="row wrap bar1">${SUBNAV('Ustawienia','CT')}<span class="sp"></span><span class="seg buy" data-scroll>${[['Full',28],['Force',9],['Eco',5],['Pistolet',4],['Wszystkie',46]].map(([a,b],i)=>`<b class="${i===0?'on':''}">${a} <i class="mono">${b}</i></b>`).join('')}</span></div>`;
const maps=`<div class="row maps">${[['Mirage',4],['Inferno',2],['Nuke',2]].map(([m,n],i)=>`<span class="chip mp ${i?'':'on'}"><img src="${KIT}de_${m.toLowerCase()}.webp">${m} <i class="mono t3">${n}</i></span>`).join('')}</div>`;
const go=(html)=>{shell(html,{tab:'Rywale',title:`<span class="crumb">Rywale /</span> Team Orka`,right:maps})};
/* gracz na radarze: numer, nick, udział; na telefonie większy (u.css) */
const tok=([x,y],no,n,sub,d)=>{const a=d<0?'end':d>0?'start':'middle';return `<g class="tk" transform="translate(${x},${y})"><circle r="16" fill="${CTB}" stroke="#08070D" stroke-width="3"/><text class="tn" text-anchor="middle" dy=".36em">${no}</text><text class="nk d${d}" text-anchor="${a}">${n}</text><text class="fr d${d}" text-anchor="${a}">${sub}</text></g>`};
const nb=(t)=>t.replace(/ · /g,' ·\u00a0').replace(/(\d) ([AB])/g,'$1\u00a0$2');
