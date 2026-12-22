/* Taktyka przykładowa „Exec A” (Mirage, T) i rysowanie kroku. Wszystko w px radaru 1024. */
Object.assign(IC,{hand:'<path d="M5 3l6 17 2.5-7L20 10.500z"/>',run:'<path d="M5 19C5 10 10 8 18 8M13 3l5 5-5 5"/>',pen:'<path d="M4 20l1-5L16 4l4 4L9 19z"/>',text:'<path d="M5 6V4h14v2M12 4v16M9 20h6"/>',nade:'<circle cx="11" cy="14" r="7"/><path d="M11 7V4h5M16 4l4 3"/>',enemy:'<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 4-6 8-6M15 16l6 6M21 16l-6 6"/>',back:'<path d="M15 5l-7 7 7 7"/>',redo:'<path d="M15 7l5 5-5 5M20 12H9a5 5 0 0 0 0 10"/>',ok:'<path d="M5 12l5 5L20 7"/>',eye:'<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',edit:'<path d="M4 20l1-5L16 4l4 4L9 19z"/>',pause:'<path d="M8 5v14M16 5v14"/>',trash:'<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>',copy:'<path d="M9 9h11v11H9zM5 15H4V4h11v1"/>'});
const OUR=TEAM.players, LIFE={smoke:18,molotov:7,flash:0,he:0}, RAD={smoke:29,molotov:24,flash:11,he:11}, NM={smoke:'S',flash:'F',molotov:'M',he:'H'};
const STEPS=[
 {n:'Default',c:100,call:'Rampa A i Palace czekają, pietruch trzyma mid',
  pos:{mako:[752,672],dzik:[790,612],hollow:[866,560],vexi:[868,640],pietruch:[690,440]},
  run:{mako:[[712,668]],dzik:[[770,625]],hollow:[[800,567]],vexi:[[845,640],[845,768],[782,772]],pietruch:[[625,473],[585,477]]},nades:[],lab:{mako:'L',dzik:'L',hollow:'T',vexi:'R',pietruch:'R'},to:{mako:'Rampa A',dzik:'Rampa A',hollow:'Rampa A',vexi:'Palace',pietruch:'Top Mid'}},
 {n:'Zbiórka',c:58,call:'Cisza. Nikt nie wychyla',
  pos:{},run:{dzik:[[772,662]],hollow:[[800,567]]},nades:[],lab:{mako:'T',dzik:'R',hollow:'R',vexi:'R',pietruch:'R'},to:{mako:'Rampa A',dzik:'Rampa A',hollow:'Rampa A',vexi:'Palace',pietruch:'Top Mid'}},
 {n:'Smoke',c:50,call:'3 smoke naraz, potem 5 s',
  pos:{},run:{mako:[[655,644]],dzik:[[712,666]],hollow:[[790,590],[770,660]],vexi:[[710,792]]},
  nades:[['mako','smoke',[500,690],'Stairs'],['dzik','smoke',[425,792],'CT'],['hollow','smoke',[452,632],'Jungle']],lab:{mako:'B',dzik:'R',hollow:'R',vexi:'R',pietruch:'R'},to:{mako:'Rampa A',dzik:'Rampa A',hollow:'Rampa A',vexi:'Palace',pietruch:'Top Mid'}},
 {n:'Wejście',c:45,call:'Flash z Palace, wchodzimy razem',
  pos:{},run:{mako:[[620,672],[596,700],[566,706]],dzik:[[668,668],[618,694]],hollow:[[700,682],[650,684],[630,730],[588,768]],vexi:[[655,798]]},
  nades:[['vexi','flash',[506,800],'Ticket'],['dzik','molotov',[530,752],'Triple'],['pietruch','molotov',[515,575],'Con']],lab:{mako:'T',dzik:'T',hollow:'R',vexi:'R',pietruch:'R'},to:{mako:'Stairs',dzik:'Tetris',hollow:'Default',vexi:'Balkon',pietruch:'Top Mid'}},
 {n:'Plant',c:37,call:'hollow stawia, reszta kryje',
  pos:{},run:{},nades:[],lab:{mako:'L',dzik:'R',hollow:'B',vexi:'R',pietruch:'R'},to:{mako:'Stairs',dzik:'Tetris',hollow:'Default',vexi:'Balkon',pietruch:'Top Mid'}}];
STEPS.forEach((s,i)=>{if(i){const p=STEPS[i-1];OUR.forEach(o=>s.pos[o]=p.run[o]?p.run[o].at(-1):p.pos[o])}});
const RIV=[['lumen',[468,838],'R'],['szarpak',[530,752],'L'],['bzyk',[515,575],'L'],['kefir',[408,505],'T'],['ostry',[178,285],'R']];
/* granat leci FLY sekund z zegara rundy, potem się rozwija; długość kroku na ekranie zależy od zegara: 42 s → ok. 3 s, 5 s → ok. 1 s */
const FLY=2,GROW=.6;
const stepMs=i=>Math.max(900,Math.min(3200,730+54*(STEPS[i].c-STEPS[i+1].c)));
const clk=s=>`${Math.floor(s/60)}:${String(Math.round(s)%60).padStart(2,'0')}`;
const nb=(t,sz=18)=>`<i class="nb" style="--c:${UC[t]};width:${sz}px;height:${sz}px">${NM[t]}</i>`;
const along=(pts,u)=>{const L=pts.slice(1).map((p,i)=>Math.hypot(p[0]-pts[i][0],p[1]-pts[i][1])),T=L.reduce((a,b)=>a+b,0);let d=u*T;for(let i=0;i<L.length;i++){if(d<=L[i])return [0,1].map(j=>pts[i][j]+(pts[i+1][j]-pts[i][j])*(L[i]?d/L[i]:0));d-=L[i]}return pts.at(-1)};
/* k = jednostki mapy na 1 px ekranu (stały rozmiar znaków niezależnie od kadru) */
function drawStep(i,{k=1,sel=null,u=0,play=false,rivals=true,labels=true,runs=true}={}){
 const s=STEPS[i],dt=STEPS[i+1]?s.c-STEPS[i+1].c:0,now=s.c-dt*u;let o='';
 const f=(sz)=>`font-size="${sz*k}" stroke="#08070D" stroke-width="${3.5*k}" paint-order="stroke" stroke-linejoin="round"`;
 // granaty: stojące z wcześniejszych kroków + rzucane teraz (tor → lot → rozwinięcie)
 STEPS.slice(0,i+1).forEach((p,j)=>p.nades.forEach(([who,t,to,name])=>{const thr=j===i,age=p.c-now-FLY,left=LIFE[t]-Math.max(0,age);if(!thr&&(left<=0||!LIFE[t]))return;
  const fly=play&&thr&&age<0,q=1+age/FLY,g=play&&thr&&age>=0?Math.min(1,age/GROW):1;
  if(play&&thr&&!LIFE[t]&&age>.9)return;
  const hot=!sel||sel===who||!thr,c=UC[t],r=RAD[t]*(fly?1:.25+.75*(1-(1-g)*(1-g))),pop=play&&thr&&!LIFE[t]&&age>=0?1-age/.9:1;
  if(thr&&(!play||fly)){const [a,b]=p.pos[who],[x,y]=to,mx=(a+x)/2-(y-b)*.12,my=(b+y)/2+(x-a)*.12;o+=`<path d="M${a} ${b}Q${mx} ${my} ${x} ${y}" fill="none" stroke="${c}" stroke-width="${2.2*k}" stroke-dasharray="${6*k} ${5*k}" opacity="${fly?.55:hot?1:.45}"/>`;
   if(fly){const v=1-q,X=v*v*a+2*v*q*mx+q*q*x,Y=v*v*b+2*v*q*my+q*q*y;o+=`<circle class="fly" cx="${X}" cy="${Y}" r="${(5.5+3*Math.sin(Math.PI*q))*k}" fill="${c}" stroke="#08070D" stroke-width="${2*k}"/>`;return}}
  o+=`<g class="nd" opacity="${pop*(hot?1:.75)}"><circle cx="${to[0]}" cy="${to[1]}" r="${r}" fill="${c}" fill-opacity="${t==='smoke'?.5:.38}" stroke="${c}" stroke-width="${2*k}"/>`;
  if(labels&&t==='molotov')o+=`<text x="${to[0]-RAD[t]-6*k}" y="${to[1]+4*k}" text-anchor="end" font-family="Geist" font-weight="600" fill="#F3F0FF" ${f(11.5)}>${name} <tspan font-family="Geist Mono" fill="${c}">${Math.max(0,Math.round(left))}s</tspan></text>`;
  else if(labels)o+=`<text x="${to[0]}" y="${to[1]-(LIFE[t]?1*k:RAD[t]+6*k)}" text-anchor="middle" font-family="Geist" font-weight="600" fill="#F3F0FF" ${f(11.5)}>${name}</text>`+(LIFE[t]?`<text x="${to[0]}" y="${to[1]+12*k}" text-anchor="middle" font-family="Geist Mono" font-weight="600" fill="${c}" ${f(10.5)}>${Math.max(0,Math.round(left))}s</text>`:'');
  o+='</g>'}));
 if(rivals)RIV.forEach(([n,[x,y],d])=>{const busy=n==='szarpak'||n==='bzyk',w=6*k;o+=`<g opacity=".85"><circle cx="${x}" cy="${y}" r="${7*k}" fill="#08070D" fill-opacity=".7" stroke="#5AA9FF" stroke-width="${2*k}"/>${labels&&!(busy&&s.nades.length&&i===3)?tx(n,x,y,d,7*k,k,'#5AA9FF',11):''}</g>`});
 if(runs)OUR.forEach(n=>{const r=s.run[n];if(!r)return;const pts=[s.pos[n],...r],hot=!sel||sel===n;if(Math.hypot(r.at(-1)[0]-s.pos[n][0],r.at(-1)[1]-s.pos[n][1])<8)return;
  o+=`<g opacity="${hot?1:.6}"><marker id="m${n}" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="4" markerHeight="4" orient="auto"><path d="M0 0L10 5L0 10z" fill="#FFC23D"/></marker><polyline points="${pts.map(p=>p.join(',')).join(' ')}" fill="none" stroke="#08070D" stroke-width="${(sel===n?7:5)*k}" stroke-linejoin="round" opacity=".6"/><polyline points="${pts.map(p=>p.join(',')).join(' ')}" fill="none" stroke="#FFC23D" stroke-width="${(sel===n?4:2.4)*k}" stroke-linejoin="round" marker-end="url(#m${n})"/></g>`});
 OUR.forEach((n,ix)=>{const w=s.nades.some(g=>g[0]===n)&&dt?.5/dt:0,v=Math.max(0,(u-w)/(1-w)),[x,y]=s.run[n]&&v?along([s.pos[n],...s.run[n]],v):s.pos[n];
  o+=`<g data-p="${n}" style="cursor:pointer">${sel===n?`<circle cx="${x}" cy="${y}" r="${19*k}" fill="#F3F0FF" fill-opacity=".14" stroke="#F3F0FF" stroke-width="${2*k}"/>`:''}<circle cx="${x}" cy="${y}" r="${12.5*k}" fill="#FFC23D" stroke="#08070D" stroke-width="${2.5*k}"/><text x="${x}" y="${y}" dy=".36em" text-anchor="middle" font-family="Geist Mono" font-weight="700" font-size="${13*k}" fill="#08070D">${ix+1}</text>${labels?tx(n,x,y,s.lab[n],(sel===n?20:13)*k,k,'#F3F0FF',13):''}</g>`});
 return o}
const tx=(t,x,y,d,r,k,c,sz)=>{const g=5*k,[X,Y,a]={L:[x-r-g,y+4*k,'end'],R:[x+r+g,y+4*k,'start'],T:[x,y-r-g,'middle'],B:[x,y+r+13*k,'middle']}[d];return `<text x="${X}" y="${Y}" text-anchor="${a}" font-family="Geist" font-weight="600" font-size="${sz*k}" fill="${c}" stroke="#08070D" stroke-width="${3.5*k}" stroke-linejoin="round" paint-order="stroke">${t}</text>`};
const acts=(i,n)=>{const s=STEPS[i],a=s.nades.filter(g=>g[0]===n).map(g=>[g[1],g[3]]);return{nades:a,run:s.run[n]&&Math.hypot(s.run[n].at(-1)[0]-s.pos[n][0],s.run[n].at(-1)[1]-s.pos[n][1])>=30&&i!==2?s.to[n]:null,at:s.to[n]}};
