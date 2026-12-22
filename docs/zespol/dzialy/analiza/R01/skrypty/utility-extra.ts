/* eslint-disable */
// @ts-nocheck
import {features} from "./utility-sim";import {prisma} from "./utility-lib";
async function main(){const {out}=await features();for(const x of out.filter(x=>x.after))console.log(x.type,x.f.id,((x.f.tick-x.m.input.rounds.find((r:any)=>r.number===x.f.roundNumber).endTick)/64).toFixed(1)+"s po końcu");await prisma.$disconnect()}
main();
