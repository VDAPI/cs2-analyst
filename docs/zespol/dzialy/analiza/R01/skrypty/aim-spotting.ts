/* eslint-disable */
// @ts-nocheck
import { PrismaClient } from "@prisma/client";
import { loadAimInput } from "@/lib/analysis/persist-aim";
import { aimError } from "@/lib/analysis/aim";
import { normalizeWeapon } from "@/lib/analysis/movement";
const prisma = new PrismaClient();
const q=(a:number[],p:number)=>{const s=[...a].sort((x,y)=>x-y);return s[Math.floor((s.length-1)*p)];};
async function main(){
 const ms=await prisma.$queryRawUnsafe<any[]>(`select id,src from mm`);
 for(const m of ms){
  const inp=(await loadAimInput(prisma,m.id))!;
  const gaps:Record<number,number>={}; const mod:Record<number,number>={}; let onsets=0; const angOn:number[]=[]; const runs:number[]=[]; let inFov=0;
  const simult:Record<string,number>={};
  for(const r of inp.rounds){
   if(!r.frames.length)continue;
   const prev=new Map<string,number>();
   let lastOnset=-1;
   for(let i=1;i<r.frames.length;i++){
     const f=r.frames[i],g=r.frames[i-1];
     gaps[f.tick-g.tick]=(gaps[f.tick-g.tick]??0)+1;
     const gm=new Map(g.players.map(p=>[p.steamId,p]));const fm=new Map(f.players.map(p=>[p.steamId,p]));
     for(const p of f.players){const o=gm.get(p.steamId);if(!o)continue;
      for(const s of p.spottedBy??[]) {const obs=fm.get(s);if(!obs||obs.team===p.team)continue;
       if(!o.spottedBy?.includes(s)){onsets++;mod[f.tick%64]=(mod[f.tick%64]??0)+1;prev.set(p.steamId+s,f.tick);
        const e=aimError(obs,p);angOn.push(e.total);if(e.total<=60)inFov++;}}
      for(const s of o.spottedBy??[]) if(!p.spottedBy?.includes(s)&&prev.has(p.steamId+s)){runs.push((f.tick-prev.get(p.steamId+s)!)/64*1000);prev.delete(p.steamId+s);}
     }}}
  // damage: is victim spotted at damage / delay to next spotted
  let n=0,sp=0,spA=0,after=0,never=0;const delay:number[]=[];
  for(const d of inp.damages){ if(!d.attackerSteamId||!normalizeWeapon(d.weapon))continue;
    const r=inp.rounds.find(x=>x.number===d.roundNumber)!;const i=r.frames.findIndex(f=>f.tick>d.tick)-1;if(i<0)continue;
    const v=r.frames[i].players.find(p=>p.steamId===d.victimSteamId),a=r.frames[i].players.find(p=>p.steamId===d.attackerSteamId);
    if(!v||!a||v.team===a.team)continue;n++;
    const see=(k:number)=>r.frames[k]?.players.find(p=>p.steamId===d.victimSteamId)?.spottedBy?.includes(d.attackerSteamId!);
    if(see(i))sp++; else { let k=i;while(k<Math.min(r.frames.length,i+16)&&!see(k))k++; if(see(k)){after++;delay.push((k-i)*62.5)}else{ let b=i;while(b>Math.max(0,i-16)&&!see(b))b--; if(see(b))spA++;else never++;} }
  }
  console.log(m.src,'gaps',JSON.stringify(gaps),'onsets',onsets,'inFov60',(inFov/onsets).toFixed(2),'ang p10/50/90',[.1,.5,.9].map(p=>q(angOn,p).toFixed(0)).join('/'),'run ms p10/50/90',[.1,.25,.5,.9].map(p=>q(runs,p).toFixed(0)).join('/'));
  console.log('  mod64',JSON.stringify(mod));
  console.log('  gun dmg',n,'spotted at dmg',(sp/n).toFixed(2),'spotted ≤1s later',(after/n).toFixed(2),'median delay',delay.length?q(delay,.5):0,'≤1s before',(spA/n).toFixed(2),'never',(never/n).toFixed(2));
 }
 await prisma.$disconnect();
}
main();
