/* eslint-disable */
// @ts-nocheck
import { load, prisma, pl, d2 } from "/home/user/audit/skrypty/taktyka-lib";
(async()=>{ const ms=await load(); const a:number[]=[],b:number[]=[]; for(const m of ms) for(const r of m.rounds.values()) for(const s of r.shots){ const p=pl(r,s.steamId,s.tick-4),q=pl(r,s.steamId,s.tick); if(!p||!q)continue; const v=Math.hypot(s.velX,s.velY); const real=d2(p,q)*16; if(real<100||real>260)continue; a.push(v/real); b.push(Math.hypot(q.velX,q.velY)/real);} a.sort((x,y)=>x-y);b.sort((x,y)=>x-y); console.log("ShotEvent v/real",a[a.length>>1].toFixed(2),"RoundTicks v/real",b[b.length>>1].toFixed(2),"n",a.length); await prisma.$disconnect();})();
