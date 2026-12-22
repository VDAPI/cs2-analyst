/* Dane PRZYKŁADOWE: Team Orka na Mirage, 4 dema (13:9, 9:13, 13:11, 7:13) = 88 rund: 42 T + 46 CT (pełny zakup 28, ustawienia jak w ../ustawienia/u.js).
   T: 35 wejść = 24 na A (11 split + 8 exec + 5 innych) + 11 na B (7 + 4).
   g: [typ, z, na, kto, ile razy ten gracz, s (T: względem wejścia, CT: zegar od 1:55), ± s, rundy, skąd xy, dokąd xy, podpis nicka [dx,dy,anchor]] */
const TN={smoke:'Smoke',flash:'Flash',molotov:'Molotov',he:'HE'};
const A_CROP=[330,414,640,480],B_CROP=[100,135,640,480],FULL=[90,140,870,750];
const SETS={T:[
 {n:'Split A',l:'Con + Rampa A',r:11,w:6,hit:'0:55',range:'1:06–0:46',site:'A',crop:A_CROP,route:[...ROUTE.ramp,[620,700],[590,750]],route2:ROUTE.midCon.concat([[540,745]]),sig:['Smoke Stairs','A',16,17],from:-28,g:[
  ['smoke','Top Mid','Window','lumen',6,-24,4,7,[700,470],[408,505],[0,-16,'middle']],
  ['smoke','Rampa A','Stairs','bzyk',8,-8,2,9,[775,640],[500,690],[14,-8,'start']],
  ['smoke','Rampa A','Jungle','kefir',7,-6,2,8,[720,665],[450,625],[0,28,'middle']],
  ['flash','Con','A','lumen',5,-2,1,6,[515,585],[545,735],[16,4,'start']]]},
 {n:'Exec A',l:'Rampa A',r:8,w:4,hit:'0:58',range:'1:12–0:46',site:'A',crop:A_CROP,route:[...ROUTE.ramp,[620,700],[590,750]],sig:['Smoke Stairs','A',16,17],from:-12,g:[
  ['smoke','Rampa A','Stairs','lumen',6,-9,1,7,[800,560],[500,690],[0,-16,'middle']],
  ['smoke','Rampa A','Jungle','kefir',6,-8,1,7,[770,640],[450,625],[14,-8,'start']],
  ['smoke','Rampa A','CT','bzyk',6,-7,2,6,[725,668],[405,795],[0,28,'middle']],
  ['molotov','Rampa A','A','szarpak',4,-3,1,5,[655,632],[592,802],[8,-14,'middle']],
  ['flash','Palace','A','ostry',5,-2,1,5,[720,790],[572,738],[0,30,'middle']]]},
 {n:'Exec B',l:'B Apps',r:7,w:3,hit:'0:52',range:'1:05–0:46',site:'B',crop:B_CROP,route:[...ROUTE.apps.slice(3),[240,285]],sig:['Smoke Market','B',6,7],from:-12,g:[
  ['smoke','B Apps','Market','lumen',6,-8,2,6,[590,205],[262,402],[0,-16,'middle']],
  ['smoke','B Apps','Short','kefir',5,-6,2,5,[455,212],[330,330],[0,-16,'middle']],
  ['molotov','B Apps','Van','szarpak',5,-3,1,5,[310,190],[172,205],[0,-16,'middle']],
  ['flash','B Apps','B','ostry',4,-1,1,5,[262,188],[232,262],[16,34,'start']]]},
 {n:'Rush B',l:'B Apps',r:4,w:1,hit:'1:33',range:'1:35–1:30',site:'B',crop:B_CROP,route:[...ROUTE.apps.slice(3),[240,285]],sig:['HE Van','B',3,3],from:-8,g:[
  ['flash','B Apps','B','ostry',3,-2,1,3,[400,190],[232,262],[0,-16,'middle']],
  ['he','B Apps','Van','kefir',3,-1,1,3,[300,192],[172,205],[0,34,'middle']]]}],
CT:[
 {n:'2 A · Con · Window · B',l:'',r:11,w:7,crop:FULL,g:[
  ['smoke','Con','Top Mid','bzyk',8,101,1,8,[516,560],[672,462],[-14,26,'end']],
  ['he','Window','Mid','kefir',7,99,2,7,[408,505],[590,478],[0,30,'middle']],
  ['molotov','A','Rampa A','szarpak',7,97,2,7,[600,740],[728,650],[0,30,'middle']],
  ['flash','B','B Apps','ostry',6,95,3,6,[200,300],[262,190],[0,30,'middle']]]},
 {n:'A · Con · Window · Short · B',l:'',r:8,w:5,crop:FULL,g:[
  ['smoke','Con','Top Mid','bzyk',6,101,1,6,[516,560],[672,462],[-14,26,'end']],
  ['flash','Short','Mid','bzyk',4,98,2,5,[480,345],[575,470],[0,-18,'middle']],
  ['molotov','A','Rampa A','lumen',4,97,2,4,[600,740],[728,650],[0,30,'middle']]]},
 {n:'2 A · Window · 2 B',l:'',r:5,w:2,crop:FULL,g:[
  ['smoke','Con','Top Mid','bzyk',4,101,1,4,[516,560],[672,462],[-14,26,'end']],
  ['molotov','B','B Apps','bzyk',3,98,2,3,[235,350],[330,192],[0,30,'middle']],
  ['molotov','A','Rampa A','szarpak',3,97,2,3,[600,740],[728,650],[0,30,'middle']]]},
 {n:'3 A · Window · B',l:'',r:2,w:2,crop:FULL,g:[
  ['smoke','Con','Top Mid','bzyk',2,101,1,2,[516,560],[672,462],[-14,26,'end']],
  ['molotov','A','Rampa A','szarpak',2,97,1,2,[600,740],[728,650],[0,30,'middle']]]},
 {n:'A · Con · 3 B',l:'',r:2,w:0,crop:FULL,g:[
  ['smoke','Con','Mid','kefir',2,100,1,2,[516,560],[590,478],[18,8,'start']],
  ['molotov','B','B Apps','bzyk',2,98,1,2,[235,350],[330,192],[0,30,'middle']]]}]};
const SIDE={T:{r:42},CT:{r:28}};
const nb=(t)=>t.replace(/ · /g,' ·\u00a0').replace(/(\d) ([AB])/g,'$1\u00a0$2');
const clock=(s)=>`${Math.floor(s/60)}:${String(s%60).padStart(2,'0')}`;
const when=(g,side)=>side==='T'?`−${-g[5]} s`:clock(g[5]);
const badge=(g,i)=>`<i class="nb" style="--c:${UC[g[0]]}">${i+1}</i>`;
/* stały „losowy” rozrzut, żeby zrzuty się nie zmieniały */
const rnd=(k)=>{const x=Math.sin(k*127.1)*43758.5453;return x-Math.floor(x)};
function setSvg(s,sel=-1,k=1,names=true){
 if(innerWidth<760)k*=1.3;const u=s.crop[2]/640*(k>1.6?1.3:k), rt=(p)=>p?path(p,{w:5*u,op:.32}):'';
 const lines=s.g.map((g,i)=>{const[a,b]=g[8],[c,d]=g[9],on=sel<0||sel===i,col=UC[g[0]],mx=(a+c)/2-(d-b)*.09,my=(b+d)/2+(c-a)*.09,R=({smoke:29,molotov:24,flash:15,he:15}[g[0]]);
  let dots='';for(let j=0;j<g[7];j++){const q=rnd(i*31+j*7+1)*6.28,z=Math.sqrt(rnd(i*17+j*3+2))*(g[0]==='flash'||g[0]==='he'?R*1.3:R*.62);dots+=`<circle cx="${c+z*Math.cos(q)}" cy="${d+z*Math.sin(q)}" r="${2.6*u}" fill="${col}" opacity=".85"/>`}
  return `<g opacity="${on?1:.16}"><path d="M${a} ${b}Q${mx} ${my} ${c} ${d}" fill="none" stroke="#08070D" stroke-width="${6*u}" opacity=".55"/><path d="M${a} ${b}Q${mx} ${my} ${c} ${d}" fill="none" stroke="${col}" stroke-width="${2.8*u}" stroke-dasharray="${8*u} ${5*u}"/><circle cx="${c}" cy="${d}" r="${R}" fill="${col}" fill-opacity=".26" stroke="${col}" stroke-width="${2*u}"/>${dots}<circle cx="${a}" cy="${b}" r="${6*u}" fill="${col}" stroke="#08070D" stroke-width="${2*u}"/></g>`}).join('');
 const marks=s.g.map((g,i)=>{const[a,b]=g[8],[c,d]=g[9],on=sel<0||sel===i,q=g[10];
  return `<g opacity="${on?1:.2}"><circle cx="${c}" cy="${d}" r="${13*u}" fill="${UC[g[0]]}" stroke="#08070D" stroke-width="${3*u}"/><text x="${c}" y="${d}" dy=".36em" text-anchor="middle" font-family="Geist Mono" font-weight="700" font-size="${17*u}" fill="#08070D">${i+1}</text>${names?`<text class="nick" x="${a+q[0]*u}" y="${b+q[1]*u}" text-anchor="${q[2]}" font-family="Geist" font-weight="600" font-size="${16*u}" fill="#F3F0FF" stroke="#08070D" stroke-width="${4*u}" paint-order="stroke">${g[3]}</text>`:''}</g>`}).join('');
 return radar(rt(s.route)+rt(s.route2)+lines+marks,{crop:s.crop,dim:.85});
}
/* Oś czasu: T względem wejścia (0), CT od startu rundy. */
function axis(s,side,sel=-1){
 const T=side==='T',lo=T?s.from:115,hi=T?0:85,pc=(v)=>(v-lo)/(hi-lo)*100;
 const ticks=T?(s.from<-15?[-28,-21,-14,-7,0]:s.from<-8?[-12,-9,-6,-3,0]:[-8,-6,-4,-2,0]):[115,105,95,85];
 const rows=[];const last=[-99,-99];
 s.g.forEach((g,i)=>{const x=pc(g[5]);const r=x-last[0]>=7?0:1;last[r]=x;rows.push(`<span class="ev" style="left:${x}%;top:${r*22}px;opacity:${sel<0||sel===i?1:.25}">${badge(g,i)}</span>`)});
 return `<div class="ax"><div class="axl">${rows.join('')}${ticks.map((t,i)=>`<span class="tk" style="left:${pc(t)}%"></span><em class="${T&&!t?'tt':''}" style="left:${pc(t)}%">${T?(t?`−${-t}`:'wejście'):clock(t)}</em>`).join('')}</div></div>`;
}
const frac=(n,o)=>`<span class="mono fr"><b>${n}</b>/${o}</span>`;
const CSS=`.nb{width:20px;height:20px;border-radius:50%;background:var(--c);color:var(--on-accent);display:inline-grid;place-items:center;font:700 12px "Geist Mono";font-style:normal;flex:none}
.fr{color:var(--text-tertiary)}.fr b{color:var(--text-primary);font-weight:700}
.tool{display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin-bottom:14px}
.ax{padding:14px 34px 4px 16px}.axl{position:relative;height:66px}.axl .ev{position:absolute;transform:translateX(-50%)}.tk{position:absolute;top:0;width:1px;height:46px;background:var(--border)}.axl em{position:absolute;top:50px;transform:translateX(-50%);font:500 11px "Geist Mono";color:var(--text-tertiary);white-space:nowrap}.axl em.tt{color:var(--t-gold);font-weight:700}.ev{z-index:1}

.main{padding-top:16px}.head{margin-bottom:8px}.tabs{margin-bottom:14px}.crumb{color:var(--text-tertiary);font-weight:500;font-size:.72em}
.maps{gap:6px}.mp{padding:4px 10px 4px 4px;border:1px solid transparent;background:var(--surface-1);color:var(--text-tertiary)}.mp i{font-style:normal}.mp img{width:22px;height:22px;border-radius:50%;object-fit:cover}.mp.on{background:var(--accent-muted);border-color:var(--accent);color:var(--text-primary)}
@media(max-width:760px){.tool{gap:8px;margin-bottom:12px;position:relative}.tool>.t3{position:absolute;right:0;top:12px}.tool .seg b{white-space:nowrap;padding:7px 11px}}`;
const maps=`<div class="row maps">${[['Mirage',4],['Inferno',2],['Nuke',2]].map(([m,n],i)=>`<span class="chip mp ${i?'':'on'}"><img src="${KIT}de_${m.toLowerCase()}.webp">${m} <i class="mono t3">${n}</i></span>`).join('')}</div>`;
const head=()=>({title:'<span class="crumb">Rywale /</span> Team Orka',right:maps,tab:'Rywale'});
const tool=(side='T')=>`<div class="tool">${SUBNAV('Utility',side)}<span class="sp"></span><span class="t3 sm">${side==='T'?'<span class="mono">42</span> rundy T':'<span class="mono">28</span> rund CT (Full)'}</span></div>`;
