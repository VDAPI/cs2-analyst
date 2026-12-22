/* eslint-disable */
// independent check: same player+tick, ticks requested every 1 vs every 4
const {createRequire}=require('module');const r=createRequire('/home/user/cs2-analyst/package.json');
const p=r('@laihoe/demoparser2');const med=a=>a.sort((x,y)=>x-y)[a.length>>1];
for(const n of ['faceit-de_mirage-6de46e85','hltv-de_inferno-2395492']){const f='/home/user/demos/'+n+'.dem';
const e=p.parseEvent(f,'round_freeze_end').map(e=>e.tick);const a=e[8],b=a+1200;
const L=s=>{const o=[];for(let t=a;t<b;t+=s)o.push(t);return o};
const g=s=>{const m=new Map();for(const x of p.parseTicks(f,['X','Y','velocity_X','velocity_Y'],L(s)))m.set(x.tick+x.steamid,x);return m};
const m1=g(1),m4=g(4);const sp=x=>Math.hypot(x.velocity_X,x.velocity_Y);const ra=[],p1=[],p4=[],pos=[];
for(const [k,x] of m4){const y=m1.get(k);if(!y||sp(y)<50)continue;ra.push(sp(x)/sp(y));p1.push(sp(y));p4.push(sp(x))}
console.log(n,'n',ra.length,'median ratio',med(ra).toFixed(2),'median speed true',med(p1).toFixed(0),'stored-style',med(p4).toFixed(0),'max true',Math.max(...p1).toFixed(0),'max stored',Math.max(...p4).toFixed(0))}
