/* eslint-disable */
// @ts-nocheck
// Czy "bliskie" HE to pudła, czy powtarzalna rutyna? + ile HE rani w zależności od czasu rundy.
import {loadAll,prisma,d2,isPro} from "./utility-lib";import {freezeEndTick} from "/home/user/cs2-analyst/src/lib/analysis/utility";
async function main(){const ms=await loadAll();const c:any={};
 for(const m of ms)for(const d of m.input.detonations.filter(d=>d.type==="HE")){const r=m.input.rounds.find(r=>r.number===d.roundNumber)!;const fr:any=[...r.frames].reverse().find(f=>f.tick<=d.tick);const p=fr?.players.find((p:any)=>p.steamId===d.throwerSteamId);if(!p)continue;const live=(d.tick-freezeEndTick(r.frames,r.startTick+960))/64;const dist=d2(p,d);
  const dmg=m.input.damages.filter(x=>x.attackerSteamId===d.throwerSteamId&&/hegrenade/.test(x.weapon)&&Math.abs(x.tick-d.tick)<=16&&fr.players.find((q:any)=>q.steamId===x.victimSteamId)?.team!==p.team).reduce((s,x)=>s+x.dmgHealth,0);
  const md=/Mid Doors/.test(m.place(d)??"")&&m.map==="de_dust2"&&live<7;const near=dist<300;if(!md&&!near)continue;
  const k=`${m.map} ${p.team} ${m.place(d)} ${md?"start<7s":""}`;const e=c[k]??={n:0,teams:new Set(),players:new Set(),dmg:0,live:[]};e.n++;e.players.add(d.throwerSteamId);e.teams.add(m.src+(isPro(m)?m.id.slice(-4):""));e.dmg+=dmg;e.live.push(Math.round(live))}
 for(const [k,e] of Object.entries<any>(c).sort((a:any,b:any)=>b[1].n-a[1].n))console.log(k,"n",e.n,"graczy",e.players.size,"mecze",[...e.teams].join(","),"dmg",e.dmg,"czas",e.live.join(","));
 // zatrzymanie wrogów przez molotowa z przykładu 1
 const m=ms.find(m=>m.src==="esea")!;const f=m.findings.find(f=>f.id==="cmxz2zo3j03m07dvnnrld8108");const d=m.input.detonations.find(d=>d.tick===f.tick&&d.type==="MOLOTOV"&&d.throwerSteamId===f.steamId)!;const r=m.input.rounds.find(r=>r.number===f.roundNumber)!;
 for(const s of [-3,-2,-1,0,1,2,3,5,7,9]){const fr=r.frames.reduce((b,x)=>Math.abs(x.tick-(f.tick+s*64))<Math.abs(b.tick-(f.tick+s*64))?x:b);console.log(s,fr.players.filter(p=>p.isAlive&&p.team==="T").map(p=>`${(m.names.get(p.steamId)??"").slice(0,7)} ${Math.round(d2(p,d))}`).join(" "))}
 await prisma.$disconnect()}
main();
