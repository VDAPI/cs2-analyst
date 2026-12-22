/* eslint-disable */
const {createRequire}=require('module');const r=createRequire('/home/user/cs2-analyst/package.json');
const p=r('@laihoe/demoparser2');const f='/home/user/demos/'+process.argv[2];
const evs=['begin_new_match','round_start','round_freeze_end','round_end','round_officially_ended','cs_win_panel_match','round_announce_match_start'];
const all=[];for(const e of evs){for(const x of p.parseEvent(f,e,[],['total_rounds_played','is_warmup_period','is_match_started','is_technical_timeout'])||[])all.push([x.tick,e,x.winner??'',x.reason??'',x.total_rounds_played,x.is_warmup_period])}
all.sort((a,b)=>a[0]-b[0]);for(const a of all)console.log(a.join('\t'));
console.log(p.listGameEvents(f).join(' '));
