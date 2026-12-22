/* eslint-disable */
// @ts-nocheck
// Czy velX/velY z RoundTicks zgadza się z przesunięciem pozycji? I z ShotEvent.velX?
import { load, sp, prisma, at } from "./aim-lib";
const q=(a:number[],p:number)=>{const s=[...a].sort((x,y)=>x-y);return s[Math.floor((s.length-1)*p)];};
(async()=>{const {mm,rounds}=await load();
for(const m of mm){const ratio:number[]=[],v:number[]=[],dv:number[]=[],shotR:number[]=[];let over=0,n=0,z=0,zn=0;
 for(const r of rounds.filter(r=>r.matchId===m.id)){for(let i=20;i<r.frames.length-1;i++)for(const [id,p] of r.frames[i].m){const o=r.frames[i-1].m.get(id);if(!o||!p.isAlive||!o.isAlive)continue;
   const d=Math.hypot(p.x-o.x,p.y-o.y)/4*64,s=sp(p);if(d>400)continue;n++;v.push(s);dv.push(d);if(s>320)over++;if(d>80)ratio.push(s/d);if(d>150){zn++;if(s<40)z++;}}
  for(const s of r.shots){const p=r.frames[at(r,s.tick)]?.m.get(s.steamId);if(p&&sp(p)>100)shotR.push(Math.hypot(s.velX,s.velY)/sp(p));}}
 console.log(m.src,m.map,'n',n,'vel p50/90/99',[.5,.9,.99].map(x=>q(v,x).toFixed(0)).join('/'),'z przesunięcia p50/90/99',[.5,.9,.99].map(x=>q(dv,x).toFixed(0)).join('/'),'stosunek p10/50/90',[.1,.5,.9].map(x=>q(ratio,x).toFixed(2)).join('/'),'>320:',(over/n).toFixed(2),'biegnie a vel~0:',(z/zn).toFixed(3),'shot/tick p50',shotR.length?q(shotR,.5).toFixed(2):'-');}
await prisma.$disconnect();})();
