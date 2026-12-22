/* eslint-disable */
// @ts-nocheck
import {loadAll,prisma,isPro,d2,M} from "./utility-lib";
import {V,H} from "./utility-verdicts";
import {freezeEndTick,grenadeKind} from "/home/user/cs2-analyst/src/lib/analysis/utility";
import {getMapLineups} from "/home/user/cs2-analyst/src/lib/analysis/persist-utility";
import {suggestLineup} from "/home/user/cs2-analyst/src/lib/analysis/lineups";
const T=64;
export async function features(){const ms=await loadAll();const out:any[]=[];
 for(const m of ms){const lineups=await getMapLineups(prisma,m.map as any,m.place as any);const us=await prisma.utilityStats.findMany({where:{matchId:m.id}});
 for(const f of m.findings){const r=m.input.rounds.find(r=>r.number===f.roundNumber)!;const at=(t:number)=>{let b:any=r.frames[0];for(const x of r.frames){if(x.tick<=t)b=x;else break}return b};
  const now=at(f.tick);const me=now.players.find((p:any)=>p.steamId===f.steamId)??at(f.tick-8).players.find((p:any)=>p.steamId===f.steamId);const side=me?.team;const en=side==="CT"?"T":"CT";const fe=freezeEndTick(r.frames,r.startTick+15*T);
  const g:any={m,f,type:f.type,pro:isPro(m),side,live:(f.tick-fe)/T,after:f.tick>r.endTick,enemiesAlive:now.players.filter((p:any)=>p.isAlive&&p.team===en).length,v:V[f.id]?.[0]};
  const det=f.type==="death_with_utility"?null:m.input.detonations.filter(d=>d.throwerSteamId===f.steamId&&Math.abs(d.tick-f.tick)<=1).sort((a,b)=>Math.abs(a.tick-f.tick)-Math.abs(b.tick-f.tick))[0];
  if(det){g.land=det;g.detKey=`${m.id}|${det.throwerSteamId}|${det.tick}|${det.type}`;g.distThrower=me?d2(me,det):1e9;
   let minE=1e9;for(const fr of r.frames){if(fr.tick<f.tick-T||fr.tick>f.tick+(det.type==="MOLOTOV"?7:1)*T)continue;for(const p of fr.players)if(p.isAlive&&p.team===en)minE=Math.min(minE,d2(p,det))}g.minE=minE;
   g.teamDmg=m.input.damages.filter(d=>d.attackerSteamId===f.steamId&&Math.abs(d.tick-det.tick)<=16&&/hegrenade/.test(d.weapon)&&now.players.find((p:any)=>p.steamId===d.victimSteamId)?.team===side&&d.victimSteamId!==f.steamId).reduce((s,d)=>s+d.dmgHealth,0);
   const thrTick=m.input.throws.filter(t=>t.steamId===f.steamId&&grenadeKind(t.weapon)===det.type&&t.tick<=f.tick).pop()?.tick??f.tick;
   g.underFire=m.input.damages.some(d=>d.victimSteamId===f.steamId&&d.attackerSteamId!==f.steamId&&d.tick>=thrTick-16&&d.tick<=thrTick+64&&!/grenade|inferno|molotov/.test(d.weapon)&&now.players.find((p:any)=>p.steamId===d.attackerSteamId)?.team===en);
  }
  if(f.type==="team_flash"||f.type==="flash_no_peek"){const a=r.frames.find(x=>x.tick>=f.tick)! as any,b=at(f.tick-1);const bl:any[]=[];for(const q of a.players){if(!q.isAlive)continue;const pv=b.players.find((x:any)=>x.steamId===q.steamId)?.flashDuration??0;if(q.flashDuration<0.3||Math.abs(q.flashDuration-pv)<=0.05)continue;
     const ang=Math.abs(((Math.atan2(det!.y-q.y,det!.x-q.x)*180/Math.PI-q.yaw+540)%360)-180);bl.push({id:q.steamId,mate:q.team===side,self:q.steamId===f.steamId,dur:q.flashDuration,ang,p:q})}
   g.bl=bl;g.mateMax=Math.max(0,...bl.filter(x=>x.mate).map(x=>x.dur));g.mateSec=bl.filter(x=>x.mate).reduce((s,x)=>s+x.dur,0);g.enSec=bl.filter(x=>!x.mate).reduce((s,x)=>s+x.dur,0);g.enMax=Math.max(0,...bl.filter(x=>!x.mate).map(x=>x.dur));
   g.mateHit=bl.some(b=>b.mate&&b.dur>=1.5&&m.input.damages.some(d=>d.victimSteamId===b.id&&d.tick>=f.tick&&d.tick<=f.tick+b.dur*T&&d.attackerSteamId&&now.players.find((p:any)=>p.steamId===d.attackerSteamId)?.team===en));
   // follow-up: walka teamu (zadane obrażenia) lub podejście ≥150 u do ślepego w czasie oślepienia+1 s
   const strong=bl.filter(x=>!x.mate&&x.dur>=1);const until=f.tick+(g.enMax+1)*T;const teamDmg=m.input.damages.some(d=>d.tick>=f.tick&&d.tick<=until&&d.roundNumber===r.number&&d.attackerSteamId&&now.players.find((p:any)=>p.steamId===d.attackerSteamId)?.team===side&&now.players.find((p:any)=>p.steamId===d.victimSteamId)?.team===en);
   g.used=teamDmg;g.mateNear=Math.min(1e9,...strong.flatMap(s=>a.players.filter((p:any)=>p.isAlive&&p.team===side).map((p:any)=>d2(p,s.p))));
   g.approach=0;const e=at(until);for(const s of strong)for(const p of a.players)if(p.isAlive&&p.team===side){const q=e.players.find((x:any)=>x.steamId===p.steamId);if(q?.isAlive)g.approach=Math.max(g.approach,d2(p,s.p)-d2(q,s.p))}}
  if(f.type==="death_with_utility"){const k=m.kills.find(k=>k.tick===f.tick&&k.victimSteamId===f.steamId);g.held=(k.victimInventory as string[]).map(grenadeKind).filter(x=>x&&x!=="DECOY").length;g.thrown=m.input.throws.filter(t=>t.steamId===f.steamId&&t.roundNumber===r.number&&t.tick>=fe).length;}
  if(f.type==="lineup_miss"){const u=us.find(u=>u.steamId===f.steamId)!;const t=(u.throws as any[]).find(t=>t.detTick===f.tick&&t.roundNumber===r.number);const h=t&&suggestLineup(t,lineups);g.originOff=h?Math.hypot(h.lineup.x-t.x,h.lineup.y-t.y):null;}
  if(f.type==="smoke_early")g.late=(f.values as any)[0]?.label==="Zgasł przed wrogiem"?(f.values as any)[0].value:null;
  out.push(g)}}
 return{ms,out}}
async function main(){const {ms,out}=await features();
 const pr={pro:0,pub:0};for(const m of ms)pr[isPro(m)?"pro":"pub"]+=m.pr;
 const rate=(a:any[],p:boolean)=>+(a.filter(x=>x.pro===p).length/pr[p?"pro":"pub"]*24).toFixed(2);
 const types=[...new Set(out.map(x=>x.type))];
 console.log("== próbka");for(const t of types){const s=out.filter(x=>x.type===t&&x.v);const c=(p:boolean|null,v:string)=>s.filter(x=>(p==null||x.pro===p)&&x.v===v).length;console.log(t,"n",s.length,"P/W/F",c(null,"P"),c(null,"W"),c(null,"F"),"| pub",c(false,"P"),c(false,"W"),c(false,"F"),"| pro",c(true,"P"),c(true,"W"),c(true,"F"))}
 console.log("po końcu rundy:",JSON.stringify(types.map(t=>[t,out.filter(x=>x.type===t&&x.after).length])));
 console.log("brak żywych wrogów:",JSON.stringify(types.map(t=>[t,out.filter(x=>x.type===t&&x.enemiesAlive===0).length])));
 // ten sam granat w kilku typach
 const by=new Map<string,any[]>();for(const x of out)if(x.detKey)by.set(x.detKey,[...(by.get(x.detKey)??[]),x]);const dup=[...by.values()].filter(a=>a.length>1);const dc:any={};for(const a of dup){const k=a.map(x=>x.type).sort().join("+");dc[k]=(dc[k]??0)+1}console.log("ten sam granat 2×:",JSON.stringify(dc));
 // seria: ten sam gracz, runda, <=5 s, ten sam typ
 for(const t of types){const a=out.filter(x=>x.type===t);let n=0;for(let i=0;i<a.length;i++)if(a.some((y,j)=>j<i&&y.f.matchId===a[i].f.matchId&&y.f.steamId===a[i].f.steamId&&y.f.roundNumber===a[i].f.roundNumber&&Math.abs(y.f.tick-a[i].f.tick)<=5*T))n++;console.log("seria ≤5 s",t,n,"/",a.length)}
 // nawyk: ten sam gracz, ten sam typ, ≥3 razy w meczu w to samo miejsce (≤300 u), zawsze bez efektu i bez wroga ≤900 u → JEDNA karta (na ostatnim)
 const hk=new Map<any,number>();for(const t of ["he_no_effect","molotov_no_effect"]){const a=out.filter(x=>x.type===t&&x.minE>900);const used=new Set();for(const x of [...a].reverse()){if(used.has(x))continue;const g=a.filter(y=>!used.has(y)&&y.f.matchId===x.f.matchId&&y.f.steamId===x.f.steamId&&d2(y.land,x.land)<=300);if(g.length>=3){g.forEach(y=>used.add(y));hk.set(x,g.length);console.log("NAWYK",t,x.m.src,x.m.map,x.m.names.get(x.f.steamId),x.side,x.m.place(x.land),"×"+g.length,"live",g.map(y=>Math.round(y.live)).join(","))}}}
 const habit=(x:any)=>hk.has(x);
 const HE1=(x:any)=>x.f.costly, HE2=(x:any)=>x.distThrower<300||x.teamDmg>=20||x.underFire;
 const TF=(x:any)=>(x.mateMax>=2&&x.enSec<x.mateSec)||x.mateHit;
 const tfKeys=new Set(out.filter(x=>x.type==="team_flash"&&TF(x)).map(x=>x.detKey));const FN0=(x:any)=>!x.used&&x.enMax>=2&&x.side==="T"&&x.mateNear<=1200;const FN=(x:any)=>FN0(x)&&!tfKeys.has(x.detKey);const HU=(x:any)=>x.f.costly||x.underFire;
 const DU=(x:any)=>!x.after&&(x.held>=3||x.thrown===0);
 const SE=(x:any)=>x.side==="T"&&x.late!=null&&x.late<=10, LM=(x:any)=>x.originOff!=null&&x.originOff<=150, ND=(x:any)=>x.enemiesAlive>0;
 const rules:Record<string,Record<string,(x:any)=>boolean>>={
  he_no_effect:{obecnie:()=>true,"tylko costly":HE1,"costly|chybiony rzut":x=>HE1(x)||HE2(x),"chybiony rzut":HE2,"costly|pod ogniem":HU,"nawyk ≥3× (karta/miejsce)":x=>habit(x),"wróg>1500":x=>x.minE>1500},
  molotov_no_effect:{obecnie:()=>true,"medium (>1500)":x=>x.f.severity==="medium","wróg nie podszedł ≤900 u":x=>x.minE>900,"<300 u od siebie":x=>x.distThrower<300,"nawyk ≥3× (karta/miejsce)":x=>habit(x)},
  team_flash:{obecnie:()=>true,"kolega ≥2 s":x=>x.mateMax>=2,"kolega≥2 s i netto strata | trafiony":TF},
  flash_no_peek:{obecnie:()=>true,"tylko T":x=>x.side==="T","bez walki w ślepocie+1 s":x=>!x.used,"T, blisko, bez walki":FN0,"jw. bez dubli z team_flash":FN},
  death_with_utility:{obecnie:()=>true,"≥3 granaty":x=>x.held>=3,"≥3 albo nic nie rzucił":DU},
  smoke_early:{obecnie:()=>true,"T i zgasł ≤10 s":SE},smoke_void:{obecnie:()=>true,"tylko T":x=>x.side==="T"},
  lineup_miss:{obecnie:()=>true,"rzut ≤150 u od lineupu":LM},nade_team_damage:{obecnie:()=>true,"żywy wróg":ND}};
 const kept=(a:any[],v:string)=>a.filter(x=>x.v===v).length;
 for(const t in rules)for(const n in rules[t]){const a=out.filter(x=>x.type===t),b=a.filter(rules[t][n]);console.log(t.padEnd(19),n.padEnd(36),"n",b.length,"pub",rate(b,false),"pro",rate(b,true),"| P",kept(b,"P")+"/"+kept(a,"P"),"W",kept(b,"W")+"/"+kept(a,"W"),"F",kept(b,"F")+"/"+kept(a,"F"))}
 console.log("lineup origin",out.filter(x=>x.type==="lineup_miss").map(x=>[x.v,Math.round(x.originOff)]));
 const variants:Record<string,(x:any)=>boolean>={
  obecnie:()=>true,
  A:(x:any)=>x.f.severity!=="low"&&!x.after&&(x.type!=="flash_no_peek"||!allTf.has(x.detKey))&&(x.type!=="he_no_effect"||!(x.teamDmg>=20)),
  B:(x:any)=>({he_no_effect:habit,molotov_no_effect:habit,team_flash:TF,flash_no_peek:FN,death_with_utility:DU,smoke_early:SE,smoke_void:()=>false,lineup_miss:LM,nade_team_damage:ND} as any)[x.type](x),
  C:(x:any)=>({he_no_effect:()=>false,molotov_no_effect:()=>false,team_flash:TF,flash_no_peek:()=>false,death_with_utility:DU,smoke_early:()=>false,smoke_void:()=>false,lineup_miss:()=>false,nade_team_damage:ND} as any)[x.type](x)};
 const allTf=new Set(out.filter(x=>x.type==="team_flash").map(x=>x.detKey));
 for(const n in variants){const b=out.filter(variants[n]);const s=b.filter(x=>x.v);console.log("WARIANT",n,"n",b.length,"pub",rate(b,false),"pro",rate(b,true),"P",kept(s,"P")+"/"+kept(out,"P"),"W",kept(s,"W")+"/"+kept(out,"W"),"F",kept(s,"F")+"/"+kept(out,"F"));if(n!=="obecnie")console.log("   per typ",types.map(t=>t+" "+rate(b.filter(x=>x.type===t),false)+"/"+rate(b.filter(x=>x.type===t),true)).join(" | "))}
 console.log("KONTROLA",types.map(t=>{const h=out.filter(x=>x.type===t&&H[x.f.id]);const c=(v:string)=>h.filter(x=>H[x.f.id][0]===v).length;return h.length?`${t} n${h.length} P${c("P")} W${c("W")} F${c("F")}`:""}).filter(Boolean).join(" | "));
 // udział na granat
 for(const p of [false,true]){const mm=ms.filter(m=>isPro(m)===p);const n=(k:string)=>mm.reduce((s,m)=>s+m.input.detonations.filter(d=>d.type===k).length,0);const c=(t:string)=>out.filter(x=>x.type===t&&x.pro===p).length;const k=(q:string)=>n(q);const pc=(a:number,b:number)=>`${a}/${b}=${(100*a/b).toFixed(0)}%`;
  console.log(p?"PRO":"PUB","na gracza na mecz HE",(k("HE")/pr[p?"pro":"pub"]*24).toFixed(2),"mol",(k("MOLOTOV")/pr[p?"pro":"pub"]*24).toFixed(2),"flash",(k("FLASH")/pr[p?"pro":"pub"]*24).toFixed(2),"smoke",(k("SMOKE")/pr[p?"pro":"pub"]*24).toFixed(2),"| HE",pc(c("he_no_effect"),k("HE")),"mol",pc(c("molotov_no_effect"),k("MOLOTOV")),"tflash",pc(c("team_flash"),k("FLASH")),"nopeek",pc(c("flash_no_peek"),k("FLASH")),"smoke",pc(c("smoke_early")+c("smoke_void"),k("SMOKE")),"śmierć",pc(c("death_with_utility"),mm.reduce((s,m)=>s+m.kills.length,0)));
  const thr=(q:string)=>mm.reduce((s,m)=>s+m.input.throws.filter(t=>grenadeKind(t.weapon)===q).length,0);console.log("  rzuty vs detonacje HE",thr("HE"),k("HE"),"MOL",thr("MOLOTOV"),k("MOLOTOV"),"FLASH",thr("FLASH"),k("FLASH"),"SMOKE",thr("SMOKE"),k("SMOKE"));
  const mv=out.filter(x=>x.pro===p&&(x.type==="molotov_no_effect"||x.type==="he_no_effect"));for(const t of ["he_no_effect","molotov_no_effect"]){const a=mv.filter(x=>x.type===t);console.log("  ",t,"pierwsze 25 s:",pc(a.filter(x=>x.live<=25).length,a.length),"wróg ≤900 u:",pc(a.filter(x=>x.minE<=900).length,a.length),"CT:",pc(a.filter(x=>x.side==="CT").length,a.length))}
  const fl=out.filter(x=>x.pro===p&&x.type==="team_flash");console.log("   team_flash: max u swoich <1,5 s",pc(fl.filter(x=>x.mateMax<1.5).length,fl.length),"tylko sam",pc(fl.filter(x=>x.bl.filter((b:any)=>b.mate).every((b:any)=>b.self)).length,fl.length),"wrogowie ślepi dłużej niż swoi",pc(fl.filter(x=>x.enSec>x.mateSec).length,fl.length));
  const fn=out.filter(x=>x.pro===p&&x.type==="flash_no_peek");console.log("   flash_no_peek: CT",pc(fn.filter(x=>x.side==="CT").length,fn.length),"team walczył w oknie",pc(fn.filter(x=>x.used).length,fn.length),"pierwsze 25 s",pc(fn.filter(x=>x.live<=25).length,fn.length));
  const du=out.filter(x=>x.pro===p&&x.type==="death_with_utility");console.log("   death: held2",du.filter(x=>x.held===2).length,"held3+",du.filter(x=>x.held>=3).length,"nic nie rzucił",du.filter(x=>x.thrown===0).length)
 }
 await prisma.$disconnect()}
if(process.argv[1].endsWith("utility-sim.ts"))main();
