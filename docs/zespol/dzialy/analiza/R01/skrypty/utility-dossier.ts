/* eslint-disable */
// @ts-nocheck
// Karta przypadku z surowych danych dla próbki każdego typu. Użycie: utility-dossier.ts <typ> [n na pulę]
import {loadAll,prisma,isPro,d2,sample,M} from "./utility-lib";
import {freezeEndTick,grenadeKind} from "/home/user/cs2-analyst/src/lib/analysis/utility";
const type=process.argv[2],n=Number(process.argv[3]??12);
const R=(x:number,d=1)=>Number(x.toFixed(d));
function fr(m:M,rn:number){return m.input.rounds.find(r=>r.number===rn)!}
export function card(m:M,f:any){
  const r=fr(m,f.roundNumber),T=64,fe=freezeEndTick(r.frames,r.startTick+15*T);
  const at=(t:number)=>{let b=r.frames[0];for(const x of r.frames){if(x.tick<=t)b=x;else break}return b as any};
  const now=at(f.tick);const nm=(id:string)=>(m.names.get(id)??id).slice(0,9);
  const me=now.players.find((p:any)=>p.steamId===f.steamId)??at(f.tick-8).players.find((p:any)=>p.steamId===f.steamId);
  const side=me.team;const pl=(p:any)=>m.place(p)??"?";
  const plant=m.bombs.find(b=>b.roundNumber===r.number&&b.type==="PLANTED");
  const L:string[]=[];
  const alive=(t:string)=>now.players.filter((p:any)=>p.isAlive&&p.team===t).length;
  L.push(`## ${f.id} ${f.type} ${m.src}/${m.map} r${r.number} ${nm(f.steamId)} ${side} live=${R((f.tick-fe)/T)}s ${plant&&plant.tick<=f.tick?`PO PLANCIE +${R((f.tick-plant.tick)/T)}s`:""} ${alive(side)}v${alive(side==="CT"?"T":"CT")} sev=${f.severity} rundaKoniec=+${R((r.endTick-f.tick)/T)}s`);
  L.push(`   ${f.detail}`);
  const det=f.type==="death_with_utility"?null:m.input.detonations.filter(d=>d.throwerSteamId===f.steamId&&Math.abs(d.tick-f.tick)<=1&&d.roundNumber===r.number).sort((a,b)=>Math.abs(a.tick-f.tick)-Math.abs(b.tick-f.tick))[0];
  const shotNear=(p:any,from:number,to:number,rng:number,team:string)=>m.shots.filter(s=>s.roundNumber===r.number&&s.tick>=from&&s.tick<=to&&!grenadeKind(s.weapon)&&!/knife/.test(s.weapon)&&d2(s,p)<rng&&now.players.find((q:any)=>q.steamId===s.steamId)?.team===team).length;
  const en=side==="CT"?"T":"CT";
  const lastSeen=(e:string,t:number)=>{for(let i=r.frames.length-1;i>=0;i--){const g=r.frames[i];if(g.tick>t)continue;const q:any=g.players.find(p=>p.steamId===e);if(!q||!q.isAlive)continue;if(q.spottedBy?.some((id:string)=>g.players.find(p=>p.steamId===id)?.team===side))return{ago:R((t-g.tick)/T),p:q};}return null};
  const land=det?{x:det.x,y:det.y,z:det.z}:null;
  if(land){
    const thr=m.input.throws.filter(t=>t.steamId===f.steamId&&grenadeKind(t.weapon)===det!.type&&t.tick<=f.tick&&f.tick-t.tick<20*T).pop();
    L.push(`   rzut ${thr?`${R((f.tick-thr.tick)/T)}s wcześniej z ${m.place(thr)} (${Math.round(d2(thr,land))}u)`:"?"} -> ${pl(land)} z=${Math.round(land.z)}`);
    L.push("   wrogowie: "+now.players.filter((p:any)=>p.isAlive&&p.team===en).map((p:any)=>{const ls=lastSeen(p.steamId,thr?.tick??f.tick);
      let min=1e9,mt=0;for(const g of r.frames){if(g.tick<f.tick-2*T||g.tick>f.tick+(det!.type==="MOLOTOV"?7:det!.type==="SMOKE"?18:2)*T)continue;const q=g.players.find(q=>q.steamId===p.steamId);if(q?.isAlive&&d2(q,land)<min){min=d2(q,land);mt=(g.tick-f.tick)/T}}
      return `${nm(p.steamId)}@${pl(p)} ${Math.round(d2(p,land))}u dz${Math.round(p.z-land.z)} min${Math.round(min)}@${R(mt)}s ${ls?`widz. ${ls.ago}s przed rzutem ${Math.round(d2(ls.p,land))}u od celu`:"niewidz."}`}).join(" | "));
    L.push("   swoi: "+now.players.filter((p:any)=>p.isAlive&&p.team===side).map((p:any)=>{const q:any=at(f.tick+5*T).players.find((q:any)=>q.steamId===p.steamId);return `${nm(p.steamId)}@${pl(p)} ${Math.round(d2(p,land))}u→5s:${q?.isAlive?Math.round(d2(q,land)):"X"}`}).join(" | "));
    L.push(`   strzały wrogów <900u od celu 5s przed: ${shotNear(land,f.tick-5*T,f.tick,900,en)}; naszych gdziekolwiek ±3s: ${shotNear(land,f.tick-3*T,f.tick+3*T,1e9,side)}`);
    const near=m.input.detonations.filter(d=>d!==det&&d.roundNumber===r.number&&Math.abs(d.tick-f.tick)<8*T&&m.input.rounds&&now.players.find((q:any)=>q.steamId===d.throwerSteamId)?.team===side);
    L.push("   inne nasze granaty ±8s: "+near.map(d=>`${d.type}${R((d.tick-f.tick)/T)}s@${pl(d)}(${Math.round(d2(d,land))}u,${nm(d.throwerSteamId)})`).join(", "));
    const dm=m.input.damages.filter(d=>d.roundNumber===r.number&&d.tick>=f.tick-3*T&&d.tick<=f.tick+6*T);
    L.push("   dmg -3..+6s: "+dm.slice(0,14).map(d=>`${R((d.tick-f.tick)/T)}s ${nm(d.attackerSteamId??"")}→${nm(d.victimSteamId)} ${d.weapon.replace("weapon_","")} ${d.dmgHealth}`).join("; "));
  }
  L.push("   kille -5..+10s: "+m.kills.filter(k=>k.roundNumber===r.number&&k.tick>=f.tick-5*T&&k.tick<=f.tick+10*T).map(k=>`${R((k.tick-f.tick)/T)}s ${nm(k.attackerSteamId)}(${now.players.find((p:any)=>p.steamId===k.attackerSteamId)?.team})x${nm(k.victimSteamId)}`).join("; "));
  if(det?.type==="FLASH"){
    const a=r.frames.find(g=>g.tick>=f.tick)! as any,b=at(f.tick-1);
    for(const q of a.players){if(!q.isAlive)continue;const pv=b.players.find((x:any)=>x.steamId===q.steamId)?.flashDuration??0;if(q.flashDuration<0.3||Math.abs(q.flashDuration-pv)<=0.05)continue;
      const until=f.tick+q.flashDuration*T;const ang=Math.abs(((Math.atan2(land!.y-q.y,land!.x-q.x)*180/Math.PI-q.yaw+540)%360)-180);
      const opp=q.team==="CT"?"T":"CT";let near=1e9,nearEnd=1e9;const e2=at(until);for(const o of a.players)if(o.isAlive&&o.team===opp)near=Math.min(near,d2(o,q));const qe=e2.players.find((x:any)=>x.steamId===q.steamId);for(const o of e2.players)if(o.isAlive&&o.team===opp&&qe)nearEnd=Math.min(nearEnd,d2(o,qe));
      let sp:number|null=null;for(const g of r.frames){if(g.tick<f.tick||g.tick>f.tick+8*T)continue;const z:any=g.players.find(x=>x.steamId===q.steamId);if(z?.isAlive&&z.spottedBy?.some((id:string)=>g.players.find(p=>p.steamId===id)?.team===opp)){sp=(g.tick-f.tick)/T;break}}
      const mv=qe?Math.round(d2(qe,q)):0;
      L.push(`   ŚLEPY ${q.team===side?"SWÓJ":"wróg"} ${nm(q.steamId)}${q.steamId===f.steamId?"(SAM)":""} ${R(q.flashDuration,2)}s @${pl(q)} ${Math.round(d2(q,land))}u od flasha kąt${Math.round(ang)}° bieg ${Math.round(Math.hypot(q.velX,q.velY))}; najbl. przeciwnik ${Math.round(near)}u→${Math.round(nearEnd)}u; widziany po ${sp==null?"-":R(sp)}s; ruch ${mv}u; broń ${q.weapon??q.activeWeapon??""}`);}
  }
  if(f.type==="death_with_utility"){
    const k=m.kills.find(k=>k.roundNumber===r.number&&k.tick===f.tick&&k.victimSteamId===f.steamId);
    let contact=f.tick;const from=f.tick-20*T;let seenFirst:number|null=null,seesFirst:number|null=null;
    for(const g of r.frames){if(g.tick<from||g.tick>f.tick)continue;const z:any=g.players.find(p=>p.steamId===f.steamId);if(!z)continue;
      if(seenFirst==null&&z.spottedBy?.some((id:string)=>g.players.find(p=>p.steamId===id)?.team===en))seenFirst=(f.tick-g.tick)/T;
      if(seesFirst==null&&g.players.some((p:any)=>p.team===en&&p.isAlive&&p.spottedBy?.includes(f.steamId)))seesFirst=(f.tick-g.tick)/T;}
    const teamInfo=now.players.filter((p:any)=>p.team===en).map((p:any)=>lastSeen(p.steamId,f.tick-2*T)).filter(Boolean).map((l:any)=>`${l.ago+2}s/${Math.round(d2(l.p,me))}u`);
    const thrown=m.input.throws.filter(t=>t.steamId===f.steamId&&t.roundNumber===r.number).map(t=>`${grenadeKind(t.weapon)}@${R((t.tick-fe)/T)}s`);
    const mm:any=at(f.tick-3*T).players.find((p:any)=>p.steamId===f.steamId);
    L.push(`   zabity przez ${nm(k.attackerSteamId)} ${k.weapon} ${Math.round(Math.hypot(k.attackerPosX-k.victimPosX,k.attackerPosY-k.victimPosY))}u @${pl(me)}${k.throughSmoke?" przez smoke":""}; ekwipunek ${JSON.stringify(k.victimInventory)}; hp 3s przed ${mm?.health}; broń ${mm?.weapon??mm?.activeWeapon}`);
    L.push(`   pierwszy raz widział wroga ${seesFirst==null?"-":R(seesFirst)}s, był widziany ${seenFirst==null?"-":R(seenFirst)}s przed śmiercią (okno 20s); info teamu ${teamInfo.join(",")}; rzucił w rundzie: ${thrown.join(",")||"nic"}`);
    L.push("   dmg z/do gracza 15s: "+m.input.damages.filter(d=>d.roundNumber===r.number&&d.tick>=f.tick-15*T&&d.tick<=f.tick&&(d.attackerSteamId===f.steamId||d.victimSteamId===f.steamId)).map(d=>`${R((d.tick-f.tick)/T)}s ${nm(d.attackerSteamId??"")}→${nm(d.victimSteamId)} ${d.weapon.replace("weapon_","")} ${d.dmgHealth}`).join("; "));
    L.push("   wrogowie: "+now.players.filter((p:any)=>p.team===en&&p.isAlive).map((p:any)=>`${nm(p.steamId)}@${pl(p)} ${Math.round(d2(p,me))}u`).join(" | ")+"  swoi: "+now.players.filter((p:any)=>p.team===side&&p.isAlive&&p.steamId!==f.steamId).map((p:any)=>`${nm(p.steamId)} ${Math.round(d2(p,me))}u`).join(" | "));
    const path=[20,15,10,5,2].map(s=>{const q:any=at(f.tick-s*T).players.find((p:any)=>p.steamId===f.steamId);return q?`-${s}s ${pl(q)} v${Math.round(Math.hypot(q.velX,q.velY))}`:""});L.push("   droga: "+path.join(", "));
  }
  return L.join("\n");
}
async function main(){const ms=await loadAll();const all=ms.flatMap(m=>m.findings.filter(f=>f.type===type).map(f=>({m,f})));
 const pro=all.filter(x=>isPro(x.m)),pub=all.filter(x=>!isPro(x.m));
 const s=[...sample(pub,Math.min(n,pub.length),2026),...sample(pro,Math.min(n,pro.length),2026)];
 for(const x of s)console.log(card(x.m,x.f)+"\n");
 await prisma.$disconnect()}
if(process.argv[1].endsWith("utility-dossier.ts"))main();
