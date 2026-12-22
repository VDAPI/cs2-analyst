/* eslint-disable */
// @ts-nocheck
import { load, prisma, sample } from "./aim-lib"; import { feat } from "./aim-cechy"; import { readFileSync } from "node:fs";
const V = JSON.parse(readFileSync(__dirname + "/aim-werdykty.json", "utf8"));
(async () => { const { fs, rOf } = await load(); const k = fs.filter((f) => f.type === "crosshair" && !V[f.id]).filter((f) => { const x = feat(rOf(f), f); return f.costly && !x.other && !x.aimOther && x.eBlind <= 0.3 && (x.known != null || x.killedMate || x.pH > x.pE); }); console.log(sample(k, 10, 3).map((f) => f.id).join(" ")); await prisma.$disconnect(); })();
