/* eslint-disable */
// Compare the DB scoreboard with the game's own scoreboard at match end.
const {createRequire}=require('module');const r=createRequire('/home/user/cs2-analyst/package.json');
const p=r('@laihoe/demoparser2');const {PrismaClient}=r('@prisma/client');const db=new PrismaClient();
const D='/home/user/demos/';const gt=Object.fromEntries(require(D+'manifest.json').fixtures.map(f=>[f.name,f]));
const props=['kills_total','deaths_total','assists_total','damage_total','headshot_kills_total','utility_damage_total','enemies_flashed_total','ace_rounds_total','4k_rounds_total','3k_rounds_total','team_num','team_rounds_total','total_rounds_played'];
(async()=>{
 const ups=await db.demoUpload.findMany({include:{match:{include:{players:true,rounds:true}}}});
 const out=[];
 for(const n of ['valve-de_mirage-472514809','faceit-de_mirage-6de46e85','esea-de_dust2-2c5bdd12','hltv-de_inferno-2395492','hltv-de_nuke-221001']){
  const f=D+n+'.dem';
  const u=ups.filter(u=>JSON.stringify(u).includes(n)).pop(); if(!u){console.log('no upload',n);continue}
  const m=u.match; const rounds=[...m.rounds].sort((a,b)=>a.number-b.number); const last=rounds.at(-1).endTick;
  const t=p.parseTicks(f,props,[last+64]);
  const R=rounds.length;
  console.log('\n##',n,'rounds',R,'score',m.scoreCT+':'+m.scoreT,'players',m.players.length);
  for(const pl of m.players.sort((a,b)=>b.kills-a.kills)){
   const g=t.find(x=>x.steamid===pl.steamId); 
   if(!g){console.log('  NO GAME ROW',pl.name,pl.kills,pl.deaths);continue}
   const gR=g.total_rounds_played||R; const gadr=+(g.damage_total/gR).toFixed(1);
   const d=(a,b)=>a===b?`${a}`:`${a}(gra ${b})`;
   console.log(' ',pl.name.padEnd(22),'K',d(pl.kills,g.kills_total),'D',d(pl.deaths,g.deaths_total),'A',d(pl.assists+pl.flashAssists,g.assists_total),'[fa '+pl.flashAssists+']','ADR',pl.adr,'gra',gadr,'UD',d(pl.utilityDamage,g.utility_damage_total),'HS%',pl.hsPercent,'gra',g.kills_total?+(100*g.headshot_kills_total/g.kills_total).toFixed(1):0,'rating',pl.hltvRating);
   out.push({n,name:pl.name,dk:pl.kills-g.kills_total,dd:pl.deaths-g.deaths_total,da:pl.assists+pl.flashAssists-g.assists_total,dadr:pl.adr-gadr,dud:pl.utilityDamage-g.utility_damage_total});
  }
  console.log('  ground truth:',JSON.stringify(gt[n].ground_truth?.players));
 }
 const s=k=>out.filter(o=>Math.abs(o[k])>(k==='dadr'?0.15:0)).length;
 console.log('\nrows',out.length,'diffs K',s('dk'),'D',s('dd'),'A',s('da'),'ADR',s('dadr'),'UD',s('dud'));
 await db.$disconnect();
})();
