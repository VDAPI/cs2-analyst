/* eslint-disable */
// @ts-nocheck
// Próbka kontrolna: przypadki, które reguła zostawia, a których nie było w pierwszej próbce.
import {features} from "./utility-sim";import {card} from "./utility-dossier";import {sample,prisma} from "./utility-lib";
const R:Record<string,(x:any)=>boolean>={
 he_no_effect:x=>x.f.costly||x.distThrower<300||x.teamDmg>=20||x.underFire,
 team_flash:x=>x.mateMax>=2&&x.enSec<x.mateSec||x.mateHit,
 death_with_utility:x=>!x.after&&(x.held>=3||x.thrown===0),
 flash_no_peek:x=>!x.used&&x.enMax>=2&&x.side==="T"&&x.mateNear<=1200};
async function main(){const {out}=await features();const t=process.argv[2],n=Number(process.argv[3]);const k=out.filter(x=>x.type===t&&!x.v&&R[t](x));
 console.log(t,"zostaje",out.filter(x=>x.type===t&&R[t](x)).length,"poza próbką",k.length);
 for(const p of [false,true])for(const x of sample(k.filter(x=>x.pro===p),n,77))console.log(`[held ${x.held} thrown ${x.thrown} costly ${x.f.costly} dist ${Math.round(x.distThrower)} teamDmg ${x.teamDmg} fire ${x.underFire}]\n`+card(x.m,x.f));
 await prisma.$disconnect()}
main();
