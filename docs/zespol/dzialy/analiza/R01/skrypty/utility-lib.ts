/* eslint-disable */
// @ts-nocheck
import { PrismaClient } from "/home/user/cs2-analyst/node_modules/@prisma/client";
import { loadUtilityInput, getMapPlaces } from "/home/user/cs2-analyst/src/lib/analysis/persist-utility";
import * as U from "/home/user/cs2-analyst/src/lib/analysis/utility";
export const prisma = new PrismaClient();
export const TYPES = ["he_no_effect","molotov_no_effect","team_flash","flash_no_peek","death_with_utility","smoke_early","smoke_void","lineup_miss","nade_team_damage"];
export interface M { id:string; map:string; src:string; pr:number; input:U.UtilityInput; shots:any[]; kills:any[]; findings:any[]; place:(p:any)=>string|null; names:Map<string,string>; rounds:any[]; bombs:any[] }
export async function loadAll(only?:string[]):Promise<M[]>{
  const mm:any[]=await prisma.$queryRawUnsafe("select id,map,src,pr::int pr from mm order by id");
  const out:M[]=[];
  for(const m of mm){ if(only&&!only.includes(m.id))continue;
    const input=(await loadUtilityInput(prisma,m.id))!;
    const rs=await prisma.round.findMany({where:{matchId:m.id},orderBy:{number:"asc"},include:{kills:true,bombs:true,players:true,shots:{select:{tick:true,steamId:true,weapon:true,x:true,y:true}}}});
    const names=new Map<string,string>();
    for(const r of rs)for(const k of r.kills){names.set(k.attackerSteamId,k.attackerName);names.set(k.victimSteamId,k.victimName)}
    const g=await prisma.grenadeEvent.findMany({where:{round:{matchId:m.id}},select:{throwerSteamId:true,throwerName:true}}); for(const x of g)names.set(x.throwerSteamId,x.throwerName);
    out.push({...m,input,shots:rs.flatMap(r=>r.shots.map(s=>({...s,roundNumber:r.number}))),kills:rs.flatMap(r=>r.kills.map(s=>({...s,roundNumber:r.number}))),bombs:rs.flatMap(r=>r.bombs.map(s=>({...s,roundNumber:r.number}))),rounds:rs,
      findings:await prisma.finding.findMany({where:{matchId:m.id,type:{in:TYPES}},orderBy:[{roundNumber:"asc"},{tick:"asc"}]}),place:(await getMapPlaces(prisma,m.map)).placeOf,names});
  }
  return out;
}
export const d2=(a:any,b:any)=>Math.hypot(a.x-b.x,a.y-b.y);
export const isPro=(m:{src:string})=>m.src==="pro";
export function rng(seed:number){return()=>{seed|=0;seed=(seed+0x6d2b79f5)|0;let t=Math.imul(seed^(seed>>>15),1|seed);t=(t+Math.imul(t^(t>>>7),61|t))^t;return((t^(t>>>14))>>>0)/4294967296}}
export function sample<T>(a:T[],n:number,seed:number){const r=rng(seed);const b=[...a];for(let i=b.length-1;i>0;i--){const j=Math.floor(r()*(i+1));[b[i],b[j]]=[b[j],b[i]]}return b.slice(0,n)}
