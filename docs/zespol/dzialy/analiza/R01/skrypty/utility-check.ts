/* eslint-disable */
// @ts-nocheck
import {loadAll,prisma,isPro,d2} from "./utility-lib";
import {freezeEndTick,analyzeUtility} from "/home/user/cs2-analyst/src/lib/analysis/utility";
async function main(){const ms=await loadAll();
 for(const m of ms){const r=m.input.rounds[3];console.log(m.id,m.map,m.src,m.input.tickRate,"r4 start",r.startTick,"f0",r.frames[0]?.tick,"fe",freezeEndTick(r.frames,0),"end",r.endTick,"nframes",r.frames.length,"spot",r.frames.some(f=>f.players.some(p=>p.spottedBy)));
  // recompute parity
  const re=analyzeUtility(m.input);const c:any={};for(const p of re)for(const x of p.moments)c[x.type]=(c[x.type]??0)+1;
  const s:any={};for(const f of m.findings)s[f.type]=(s[f.type]??0)+1;console.log(JSON.stringify(c),"\n",JSON.stringify(s));
  // flash timing
  const h:any={};for(const d of m.input.detonations.filter(d=>d.type==="FLASH")){const rr=m.input.rounds.find(r=>r.number===d.roundNumber)!;const fr=rr.frames;const i=fr.findIndex(f=>f.tick>=d.tick);if(i<1)continue;for(const p of fr[i].players){if(!p.isAlive)continue;let prev=fr[i-1].players.find(q=>q.steamId===p.steamId)?.flashDuration??0;for(let k=0;k<4;k++){const q=fr[i+k]?.players.find(q=>q.steamId===p.steamId);if(q&&q.flashDuration>0.3&&Math.abs(q.flashDuration-prev)>0.05){const key=`+${fr[i+k].tick-d.tick}`;h[key]=(h[key]??0)+1}if(q)prev=q.flashDuration}}}
  console.log("flash onset",JSON.stringify(h));
 }
 await prisma.$disconnect()}
main();
