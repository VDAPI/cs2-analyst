/* eslint-disable */
// @ts-nocheck
// Rytm spottingu: długości przebiegów i odstępy zmian maski (na ofiarę i na obserwatora)
import { PrismaClient } from "@prisma/client";
import { loadAimInput } from "@/lib/analysis/persist-aim";
import { aimError } from "@/lib/analysis/aim";
const prisma = new PrismaClient();
const q=(a:number[],p:number)=>{const s=[...a].sort((x,y)=>x-y);return s[Math.floor((s.length-1)*p)];};
async function main(){
 const ms=await prisma.$queryRawUnsafe<any[]>(`select id,src from mm`);
 const H:Record<number,number>={}; const D1:Record<number,number>={}, D2:Record<number,number>={};
 const dl:Record<string,number[]>={'-1000':[],'-500':[],'-250':[],'0':[],'250':[],'500':[]};
 let sameSpan=0;
 for(const m of ms){const inp=(await loadAimInput(prisma,m.id))!;
  for(const r of inp.rounds){const on=new Map<string,number>();const lastT=new Map<string,number>(),lastO=new Map<string,number>();
   const idx=r.frames.map(f=>new Map(f.players.map(p=>[p.steamId,p])));
   for(let i=1;i<r.frames.length;i++){const f=r.frames[i];
    for(const p of f.players){const o=idx[i-1].get(p.steamId);if(!o||!p.isAlive)continue;
      for(const s of new Set([...(p.spottedBy??[]),...(o.spottedBy??[])])){const ob=idx[i].get(s);if(!ob||ob.team===p.team||!ob.isAlive)continue;
       const a=!!p.spottedBy?.includes(s),b=!!o.spottedBy?.includes(s);if(a===b)continue;
       const L=lastT.get(p.steamId);if(L!==undefined&&f.tick!==L){const d=(f.tick-L);if(d<=160)D1[d]=(D1[d]??0)+1;}lastT.set(p.steamId,f.tick);
       const M=lastO.get(s);if(M!==undefined&&f.tick!==M){const d=(f.tick-M);if(d<=160)D2[d]=(D2[d]??0)+1;}lastO.set(s,f.tick);
       const key=p.steamId+s;
       if(a){on.set(key,f.tick);for(const k of Object.keys(dl)){const j=i+Number(k)/62.5;const pp=idx[j]?.get(p.steamId),oo=idx[j]?.get(s);if(pp?.isAlive&&oo?.isAlive)dl[k].push(aimError(oo,pp).total);}}
       else if(on.has(key)){const d=f.tick-on.get(key)!;H[d]=(H[d]??0)+1;on.delete(key);}
      }}}}}
 const show=(h:Record<number,number>)=>Object.entries(h).filter(([k])=>+k<=160).map(([k,v])=>k+':'+v).join(' ');
 console.log('długość przebiegu (ticki)',show(H));console.log('odstęp zmian na ofiarę',show(D1));console.log('odstęp zmian na obserwatora',show(D2));
 for(const k of Object.keys(dl))console.log('błąd celownika przy',k,'ms od onsetu: n',dl[k].length,'p25/50/75/90',[.25,.5,.75,.9].map(x=>q(dl[k],x).toFixed(1)).join('/'));
 await prisma.$disconnect();}
main();
