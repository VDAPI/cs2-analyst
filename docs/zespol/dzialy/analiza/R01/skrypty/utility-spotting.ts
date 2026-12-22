/* eslint-disable */
// @ts-nocheck
// Czy spottedBy mówi prawdę? Dla każdego trafienia z broni palnej: czy ofiara była "widziana" przez strzelca / team w ±0,25 s.
import {loadAll,prisma} from "./utility-lib";
async function main(){const ms=await loadAll();for(const m of ms){let n=0,byAtt=0,byTeam=0,any=0;const byObs:any={};let fv=0,ft=0;
 const teamSelf={own:0,opp:0};const perObs=new Map<string,[number,number]>();
 for(const r of m.input.rounds){for(const f of r.frames)for(const p of f.players)if(p.isAlive){ft++;const o=(p.spottedBy??[]);if(o.some(id=>f.players.find(q=>q.steamId===id)?.team!==p.team))fv++;for(const id of o){const q=f.players.find(q=>q.steamId===id);if(q)teamSelf[q.team===p.team?"own":"opp"]++}}}
 for(const d of m.input.damages){if(!d.attackerSteamId||/grenade|inferno|molotov|knife|c4|world|planted/.test(d.weapon))continue;const r=m.input.rounds.find(r=>r.number===d.roundNumber)!;const fs=r.frames.filter(f=>Math.abs(f.tick-d.tick)<=16);if(!fs.length)continue;const at=fs[0].players.find(p=>p.steamId===d.attackerSteamId)?.team,vt=fs[0].players.find(p=>p.steamId===d.victimSteamId)?.team;if(at===vt)continue;n++;
  let a=false,t=false;for(const f of fs){const v=f.players.find(p=>p.steamId===d.victimSteamId);if(!v?.spottedBy)continue;if(v.spottedBy.includes(d.attackerSteamId))a=true;if(v.spottedBy.some(id=>f.players.find(q=>q.steamId===id)?.team===at))t=true}
  if(a)byAtt++;if(t)byTeam++;const o=perObs.get(d.attackerSteamId)??[0,0];o[0]++;if(a)o[1]++;perObs.set(d.attackerSteamId,o)}
 console.log(m.map,m.src,"trafień",n,"widział strzelec",(byAtt/n).toFixed(2),"widział team",(byTeam/n).toFixed(2),"ramki z widzianym",(fv/ft).toFixed(3),JSON.stringify(teamSelf),[...perObs].map(([k,[a,b]])=>`${(m.names.get(k)??k).slice(0,8)} ${b}/${a}`).join(" "));}
 await prisma.$disconnect()}
main();
