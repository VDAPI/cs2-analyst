// Wspólne dla lineupy-a/b/c: jeden zestaw rzutów, jedna definicja „sposobu”, te same werdykty i ikony co granaty. Potrzebuje dane.js, kit.js, radary-wektor.js.
const V="dppspdddpdpdddssddddpdddpddddpddpddddppdddpdpddpdppdddsdpddddpdddppsddpdspdddddddddppsdsddddspppppppddppddddpdpdpddpddpdddpddsppdpdppsdddddddddppdd";
const IC={SMOKE:'M7 20a5.4 5.4 0 0 1-.7-10.7A6.3 6.3 0 0 1 18 9.6 5.3 5.3 0 0 1 17.6 20Z',FLASH:'M14 1 4 14h6l-2 9L20 9h-7z',HE:'M12 8a7.5 7.5 0 1 1 0 15 7.5 7.5 0 0 1 0-15ZM9 2h5v4H9zM15 2h5v2.5h-5z',MOLOTOV:'M12.5 1c.8 4.6 6.5 7 6.5 13.5a7 7 0 0 1-14 0c0-3.6 1.8-5.300 3-7.500.6 2 1.300 2.700 2.400 3.200C10.800 8 10.800 5 12.500 1Z'};
const HE_MIN=20,ROW=3; // HE działa od 20 HP (jak w granatach); ROW = tyle zgodnych rzutów jednego gracza to „umie”
const CEL=144,START=50; // cel: lądowania ≤ 144 u od wspólnego punktu (promień smoka); start: ≤ 50 u od środka grupy i ta sama technika
const VC={d:'--good',p:'--text-tertiary',s:'--mistake',n:'--smoke'},PL={SMOKE:'Smoke',FLASH:'Flash',MOLOTOV:'Molotov',HE:'HE'};
const TECH={stand:'z miejsca',walk:'w chodzie',run:'w biegu',jump:'skok z miejsca'};
const NICK={0:'Подсосник',5:'Голова'},nick=p=>NICK[p]||D.players[p];
const mob=innerWidth<768,q=s=>document.querySelector(s),mean=(a,f)=>a.reduce((s,x)=>s+f(x),0)/a.length,uniq=a=>[...new Set(a)];
const T=D.nades.map((n,i)=>({...n,c:n.type==='SMOKE'?'n':n.type==='HE'&&V[i]==='d'&&n.dmg<HE_MIN?'p':V[i]})).filter(n=>n.s==='T');
const clock=s=>{s=Math.round(s);return Math.floor(s/60)+':'+String(s%60).padStart(2,'0')},m1=u=>(u*.01905).toFixed(1).replace('.',',')+' m';
const cell=(x,y)=>{const f=v=>Math.floor(v/D.cell);return D.cells.find(c=>f(c.x)===f(x)&&f(c.y)===f(y))?.place},top1=a=>{const c={};a.forEach(x=>x&&(c[x]=(c[x]||0)+1));return Object.entries(c).sort((a,b)=>b[1]-a[1])[0]?.[0]||''};
/** Nazwa: najczęstszy callout rzutów w grupie (ten sam, którym liczą granaty). */
const land=a=>top1(a.map(n=>n.to)),from=a=>top1(a.map(n=>n.from));
const dL=(a,b)=>Math.hypot(a.lx-b.lx,a.ly-b.ly);
/** Sposób = start, technika i cel; `kto` = opcjonalnie tylko jeden gracz. */
function sposoby(a){const o=[];for(const t of a){const w=o.find(w=>w.tech===t.tech&&Math.hypot(mean([...w.a,t],n=>n.fx)-t.fx,mean([...w.a,t],n=>n.fy)-t.fy)<=START);w?w.a.push(t):o.push({tech:t.tech,a:[t]})}
for(const w of o){w.from=from(w.a);w.to=land(w.a);w.type=w.a[0].type;w.who=uniq(w.a.map(n=>n.p));w.fx=mean(w.a,n=>n.fx);w.fy=mean(w.a,n=>n.fy);w.lx=mean(w.a,n=>n.lx);w.ly=mean(w.a,n=>n.ly);w.max=Math.max(...w.who.map(p=>w.a.filter(n=>n.p===p).length));w.tr=w.tech!=='run'&&w.tech!=='walk'&&w.a.length>1}
return o.sort((x,y)=>y.tr-x.tr||y.a.length-x.a.length)}
/** Cele jednego typu: największa grupa lądowań, potem reszta. */
function cele(type){let L=T.filter(n=>n.type===type);const o=[];while(L.length){const a=L.map(c=>L.filter(u=>dL(u,c)<=CEL)).sort((x,y)=>y.length-x.length)[0];L=L.filter(n=>!a.includes(n));o.push({type,a,to:land(a),lx:mean(a,n=>n.lx),ly:mean(a,n=>n.ly),w:sposoby(a)})}return o}
const CELE=Object.fromEntries(Object.keys(IC).map(k=>[k,cele(k)])),SPOSOBY=Object.values(CELE).flat().flatMap(c=>c.w);
const efekt=a=>a[0].type==='SMOKE'?'':a.filter(n=>n.c==='d').length+'/'+a.length;
// ── rysowanie ──
const col=n=>css(VC[n.c]),F=(s,w=600)=>`${w} ${s}px 'Chakra Petch'`,M=s=>`600 ${s}px 'Geist Mono'`;
const svg=(t,c='currentColor',s=16)=>`<svg class="ic" width="${s}" height="${s}" viewBox="0 0 24 24" fill="${c}"><path d="${IC[t]}"/></svg>`;
function icon(g,t,x,y,s,c){g.save();g.translate(x-s/2,y-s/2);g.scale(s/24,s/24);g.fillStyle=c;g.fill(new Path2D(IC[t]));g.restore()}
function spread(a,gap){for(let z=0;z<150;z++)for(const p of a)for(const o of a){if(p===o)continue;const dx=o.X-p.X,dy=o.Y-p.Y||.1,d=Math.hypot(dx,dy),m=p.r+o.r+gap;if(d<m){const k=(m-d)/2/d,a=p.fix?0:o.fix?2:1,b=o.fix?0:p.fix?2:1;p.X-=dx*k*a;p.Y-=dy*k*a;o.X+=dx*k*b;o.Y+=dy*k*b}}}
const boxes=[],hit=(a,b)=>a[0]<b[2]&&a[2]>b[0]&&a[1]<b[3]&&a[3]>b[1],gapTo=(b,c)=>Math.hypot(Math.max(b[0]-c.X,0,c.X-b[2]),Math.max(b[1]-c.Y,0,c.Y-b[3]))-c.r,block=n=>boxes.push([n.X-n.r-1,n.Y-n.r-1,n.X+n.r+1,n.Y+n.r+1]);
/** Podpis zawsze najbliżej swojego koła (jak w granatach); ic = ikona typu przed nazwą. */
function tag(g,R,n,t,all,{f,c=css('--text-primary'),h=mob?13:16,far=26,soft=[],ic,sztywno}={}){g.font=f;const e=ic?h+1:0,w=g.measureText(t).width+4+e;let B=null;for(const luz of sztywno?[0]:[0,1]){if(B)break;for(let d=2;d<=(luz?56:far);d+=3)for(let i=0;i<24;i++){const A=Math.PI/2+i*Math.PI/12,x=n.X+Math.cos(A)*(n.r+d+w/2),y=n.Y+Math.sin(A)*(n.r+d+h/2),b=[x-w/2,y-h/2,x+w/2,y+h/2];if(b[0]<4||b[2]>R.W-4||b[1]<3||b[3]>R.H-3||boxes.some(k=>hit(k,b)))continue;
const own=gapTo(b,n);if(own<1)continue;const near=Math.min(99,...all.filter(o=>o!==n).map(o=>gapTo(b,o)));if(!luz&&near<own+3)continue;const cost=own*3+(near<own+8?6:0)+(Math.abs(Math.cos(A))>.2&&Math.abs(Math.sin(A))>.2?3:0)+(Math.sin(A)<0?1:0)+Math.min(5,soft.filter(p=>p[0]>b[0]-3&&p[0]<b[2]+3&&p[1]>b[1]-3&&p[1]<b[3]+3).length)*7;if(!B||cost<B.cost)B={cost,y,b,own,luz}}}
if(!B)return sztywno||console.log('BRAK PODPISU',t);boxes.push(B.b);if(B.luz||B.own>12){const X=Math.max(B.b[0],Math.min(B.b[2],n.X)),Y=Math.max(B.b[1],Math.min(B.b[3],n.Y)),a=Math.atan2(Y-n.Y,X-n.X);g.beginPath();g.moveTo(n.X+Math.cos(a)*n.r,n.Y+Math.sin(a)*n.r);g.lineTo(X,Y);g.strokeStyle=c;g.lineWidth=1;g.stroke()}g.fillStyle='rgba(8,7,13,.72)';g.beginPath();g.roundRect(B.b[0]-2,B.b[1]-1,w+4,h+2,4);g.fill();if(ic)icon(g,ic,B.b[0]+h/2,B.y,h-2,c);label(g,t,B.b[0]+2+e,B.y+.5,{f,c,a:'left'})}
/** Wiązka od miejsca rzutu do brzegu koła celu, coraz grubsza. Zwraca punkty (podpisy je omijają). */
function wiazka(g,a,n,c,w,al=1,dash){const dx=n.X-a[0],dy=n.Y-a[1],L=Math.hypot(dx,dy);if(L<n.r+6)return[];const ex=n.X-dx/L*(n.r+2),ey=n.Y-dy/L*(n.r+2),cx=(a[0]+ex)/2-dy*.07,cy=(a[1]+ey)/2+dx*.07,px=-dy/L,py=dx/L;g.save();g.globalAlpha=al;
if(dash){g.setLineDash(dash);g.lineWidth=w;g.strokeStyle=c;g.beginPath();g.moveTo(...a);g.quadraticCurveTo(cx,cy,ex,ey);g.stroke()}else{const G=g.createLinearGradient(...a,ex,ey);G.addColorStop(0,c+'44');G.addColorStop(1,c);g.fillStyle=G;g.beginPath();g.moveTo(a[0]-px*.8,a[1]-py*.8);g.quadraticCurveTo(cx-px*w*.55,cy-py*w*.55,ex-px*w,ey-py*w);g.lineTo(ex+px*w,ey+py*w);g.quadraticCurveTo(cx+px*w*.55,cy+py*w*.55,a[0]+px*.8,a[1]+py*.8);g.fill()}
g.restore();return Array.from({length:26},(_,i)=>{const t=i/25;return[(1-t)**2*a[0]+2*t*(1-t)*cx+t*t*ex,(1-t)**2*a[1]+2*t*(1-t)*cy+t*t*ey]})}
function krazek(g,n,{c,on,ring,txt,ic,s}){g.beginPath();g.arc(n.X,n.Y,n.r,0,7);g.fillStyle='rgba(8,7,13,.92)';g.fill();if(on){g.fillStyle=css('--accent-hover')+'55';g.fill()}
const lw=on?3:2;if(ring){let a0=-Math.PI/2;for(const k of ring){const a1=a0+Math.PI*2/ring.length;g.beginPath();g.arc(n.X,n.Y,n.r-1.5,a0+(ring.length>1?.07:0),a1);g.lineWidth=3;g.strokeStyle=k;g.stroke();a0=a1}if(on){g.beginPath();g.arc(n.X,n.Y,n.r+2.5,0,7);g.lineWidth=2;g.strokeStyle=css('--accent-hover');g.stroke()}}else{g.beginPath();g.arc(n.X,n.Y,n.r-lw/2,0,7);g.lineWidth=lw;g.strokeStyle=c;g.stroke()}
if(ic)icon(g,ic,n.X,n.Y,s,css('--text-primary'));if(txt)label(g,txt,n.X,n.Y+.5,{f:M(s)})}
const kropka=(g,x,y,r,c)=>{g.beginPath();g.arc(x,y,r,0,7);g.fillStyle=c;g.fill();g.lineWidth=2;g.strokeStyle=css('--canvas');g.stroke()};
// ── Stań: zbliżenie do najbliższych ścian, prawdziwa wielkość gracza (32 u), stożek = kierunek ──
const OBRYS=new Path2D(WEKTOR.de_mirage.f),MM=MAPS.de_mirage,SOND=document.createElement('canvas').getContext('2d'),wsr=(x,y)=>SOND.isPointInPath(OBRYS,(x-MM.x)/MM.s,(MM.y-y)/MM.s,'evenodd');
const sciana=(t,dx,dy)=>{for(let u=4;u<=320;u+=2)if(!wsr(t.fx+dx*u,t.fy+dy*u))return u;return 0};
let SIM;async function stan(el,a,akt,{min=430,pad=46}={}){SIM??=await(async()=>{const i=new Image();i.src='radary-mirage.webp';await i.decode();return i})();el.querySelector('canvas')?.remove();const c=document.createElement('canvas'),{width:w,height:h}=el.getBoundingClientRect(),d=devicePixelRatio;c.width=w*d;c.height=h*d;el.prepend(c);const g=c.getContext('2d');g.scale(d,d);
const near=(p,m)=>{const x=sciana(akt,...p),y=sciana(akt,...m);return !x&&!y?null:!y||x&&x<=y?[...p,x]:[...m,y]},W=[near([1,0],[-1,0]),near([0,1],[0,-1])].filter(Boolean),yw=akt.yaw*Math.PI/180;
const P=[...a.map(t=>[t.fx,t.fy]),...W.map(([x,y,u])=>[akt.fx+x*u,akt.fy+y*u]),[akt.fx+Math.cos(yw)*150,akt.fy+Math.sin(yw)*150]],X=P.map(p=>p[0]),Y=P.map(p=>p[1]),x0=Math.min(...X),x1=Math.max(...X),y0=Math.min(...Y),y1=Math.max(...Y);
const z=Math.min((w-2*pad)/Math.max(x1-x0,min*.5),(h-2*pad)/Math.max(y1-y0,min*.5),w/min),S=(x,y)=>[w/2+(x-(x0+x1)/2)*z,h/2-(y-(y0+y1)/2)*z],[ox,oy]=S(MM.x,MM.y),k=z*MM.s;
g.save();g.translate(ox,oy);g.scale(k,k);g.save();g.clip(OBRYS,'evenodd');g.imageSmoothingQuality='high';g.drawImage(SIM,0,0,1024,1024);g.restore();g.lineWidth=2/k;g.strokeStyle='rgba(185,178,214,.75)';g.stroke(OBRYS);g.restore();
const L=Math.hypot(w,h)*.62;for(const t of [...a].sort((x,y)=>(x===akt)-(y===akt))){const on=t===akt,b=-t.yaw*Math.PI/180,[x,y]=S(t.fx,t.fy);if(on){const G=g.createRadialGradient(x,y,6,x,y,L);G.addColorStop(0,'rgba(176,140,255,.75)');G.addColorStop(1,'rgba(176,140,255,.04)');g.fillStyle=G;g.beginPath();g.moveTo(x,y);g.arc(x,y,L,b-.1,b+.1);g.fill()}
if(on)for(const[dx,dy,u]of W){const[wx,wy]=S(t.fx+dx*u,t.fy+dy*u);g.setLineDash([4,4]);g.lineWidth=1.5;g.strokeStyle='#F3F0FF';g.beginPath();g.moveTo(x,y);g.lineTo(wx,wy);g.stroke();g.setLineDash([]);g.lineWidth=3;g.beginPath();g.moveTo(wx-dy*9,wy-dx*9);g.lineTo(wx+dy*9,wy+dx*9);g.stroke();const far=Math.hypot(wx-x,wy-y)>70,b=W.find(v=>v[0]&&v[2]*z<40),sb=b?b[0]:1;if(dx)label(g,m1(u),far?(x+wx)/2:wx+dx*8,far?y-13:y,{f:M(13),a:far?'center':dx>0?'left':'right'});else label(g,m1(u),x+sb*((b?b[2]*z:0)+8),Math.abs(wy-y)<40?wy:(y+wy)/2,{f:M(13),a:sb>0?'left':'right'})}
const r=Math.max(on?8:5,16*z);g.beginPath();g.arc(x,y,r,0,7);g.globalAlpha=on?1:.55;g.fillStyle=css('--t-gold');g.fill();g.globalAlpha=1;g.lineWidth=2.5;g.strokeStyle=css('--canvas');g.stroke();if(a.length>1&&(on?a.some(o=>o!==t&&Math.hypot(o.fx-t.fx,o.fy-t.fy)*z>34):Math.hypot(akt.fx-t.fx,akt.fy-t.fy)*z>34))label(g,'R'+t.r,x,y-r-11,{f:M(12),c:css(on?'--text-primary':'--text-secondary')})}}
/** Rzut z punktu, w którym gracz stał w czasie freeze = jego respawn. */
const respawn=t=>D.pos.some(p=>p[0]===t.r&&p[2]===t.p&&p[1]<=4&&Math.hypot(p[4]-t.fx,p[5]-t.fy)<8);
const stanTytul=(w,x='')=>`<em>${w.tr?'Stań':'Miejsce rzutu'} · ${w.from}${w.a.every(respawn)?' <span class="muted">(respawn)</span>':''}${x}</em>`;
/** Pasek pod „Stań”: technika i kąt celowania. */
const kat=t=>{const p=Math.round(-t.pitch),r=p*Math.PI/180,x=(7+22*Math.cos(r)).toFixed(1),y=(22-22*Math.sin(r)).toFixed(1);return`<svg width="32" height="26" viewBox="0 0 32 26" fill="none" stroke-linecap="round" class="ic"><path d="M7 22H29" stroke="var(--text-disabled)" stroke-width="2"/><path d="M7 22L${x} ${y}" stroke="var(--accent-hover)" stroke-width="2.5"/><circle cx="7" cy="22" r="3" fill="var(--t-gold)"/></svg><b class="mono">${Math.abs(p)}°</b> w ${p<0?'dół':'górę'}`};
const jak=t=>`<div class="jak"><span>${TECH[t.tech]}</span><span>${kat(t)}</span></div>`;
const chipy=(f,on)=>Object.keys(IC).map(t=>`<span class="chip ${on(t)?'on':''}">${svg(t)}<span class="mono">${f(t)}</span></span>`).join('');
