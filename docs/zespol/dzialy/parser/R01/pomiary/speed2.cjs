/* eslint-disable */
const {createRequire}=require('module');const r=createRequire('/home/user/cs2-analyst/package.json');
const p=r('@laihoe/demoparser2');const [,,name,mode]=process.argv;const f='/home/user/demos/'+name+'.dem';
const T=["X","Y","Z","pitch","yaw","health","armor_value","is_alive","team_num","active_weapon_name","flash_duration","active_weapon_ammo","approximate_spotted_by"];
const V=["velocity_X","velocity_Y","velocity_Z"];
const E=p.parseEvents(f,['round_end','round_freeze_end','player_death','player_hurt','weapon_fire']);
const by=n=>E.filter(e=>e.event_name===n).map(e=>e.tick);
const ends=by('round_end'),last=Math.max(...ends),first=Math.min(...ends)-8000;
const list=(a,b,s)=>{const o=[];for(let t=a;t<b;t+=s)o.push(t);return o};
let rows=0;const run=(props,w)=>{const c=p.parseTicks(f,props,w,null,true);rows+=c[Object.keys(c)[0]].length};
const quarters=l=>{const q=Math.ceil(l.length/4);return[0,1,2,3].map(i=>l.slice(i*q,(i+1)*q))};
const U=(...a)=>[...new Set(a.flat())].sort((a,b)=>a-b);
const t0=performance.now();let info='';
if(mode==='merged')run(["X","Y","Z","last_place_name","team_num","current_equip_value","balance","comp_rank","comp_rank_type","rank","inventory"].filter(x=>x!=='comp_rank'),U(by('round_freeze_end'),by('player_death').filter(t=>t>first),list(first,last,64),[last-10,last-5]));
if(mode==='sepsum'){run(["team_num","current_equip_value","balance"],by('round_freeze_end'));p.parseEvent(f,'player_death',['inventory']);run(["X","Y","Z","last_place_name"],list(first,last,64));run(["rank","comp_rank_type"],[last-10,last-5])}
if(mode==='vel4')quarters(list(first,last,4)).forEach(q=>run([...T,...V],q));
if(mode==='novel4')quarters(list(first,last,4)).forEach(q=>run(T,q));
if(mode==='novelplace4')quarters(list(first,last,4)).forEach(q=>run([...T,'last_place_name'],q));
if(mode==='hybrid'){const s=new Set(list(first,last,4));for(const t of by('player_hurt'))if(t>first)for(let k=-96;k<=32;k++)s.add(t+k);const l=[...s].sort((a,b)=>a-b);info=`ticks ${l.length} vs ${Math.round((last-first)/4)}`;quarters(l).forEach(q=>run(T,q))}
if(mode==='hybrid2'){const s=new Set(list(first,last,4));const add=(t,a,b)=>{if(t>first)for(let k=a;k<=b;k++)s.add(t+k)};for(const t of by('player_hurt'))add(t,-96,32);for(const e of E)if(e.event_name==='weapon_fire'&&!/knife|bayonet|grenade|flash|molotov|decoy|c4/.test(e.weapon))add(e.tick,-64,8);const l=[...s].sort((a,b)=>a-b);info=`ticks ${l.length} vs ${Math.round((last-first)/4)}`;quarters(l).forEach(q=>run(T,q))}
console.log(name.slice(0,14),mode,((performance.now()-t0)/1000).toFixed(2)+'s rows',rows,info);
