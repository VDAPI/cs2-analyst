/* eslint-disable */
// @ts-nocheck
/** Skutek błędu 4×: te same analizy aplikacji na prędkościach z klatek podzielonych przez 4 (nic nie zapisuje). */
import { load, db, med, perMatch } from "./strzelanie-dane"; import { loadAimInput } from "../../cs2-analyst/src/lib/analysis/persist-aim"; import { analyzeAim } from "../../cs2-analyst/src/lib/analysis/aim"; import { loadMechanicsInput } from "../../cs2-analyst/src/lib/analysis/persist-mechanics"; import { analyzeMovement } from "../../cs2-analyst/src/lib/analysis/movement";
(async () => { const ms: any[] = await db.$queryRaw`select id,src,pr::int pr from mm`; const T: any = {}; const cs: any = { dzis: { pro: [], pub: [] }, po: { pro: [], pub: [] } };
  for (const m of ms) { const g = m.src === "pro" ? "pro" : "pub"; for (const k of ["dzis", "po"]) { const q = k === "po" ? 4 : 1; const fix = (inp: any) => ({ ...inp, rounds: inp.rounds.map((r: any) => ({ ...r, frames: r.frames.map((f: any) => ({ ...f, players: f.players.map((p: any) => ({ ...p, velX: p.velX / q, velY: p.velY / q, velZ: p.velZ / q })) })) })) });
    const a = analyzeAim(fix(await loadAimInput(db, m.id))); for (const p of a) for (const x of p.moments) { if (!["noise", "jump", "dry_peek"].includes(x.type)) continue; const o = ((T[x.type] ??= {})[`${k}.${g}`] ??= 0); T[x.type][`${k}.${g}`] = o + 1; }
    for (const p of analyzeMovement(fix(await loadMechanicsInput(db, m.id)) as any)) if (p.counterStrafes >= 3) cs[k][g].push(p.counterStrafeMedianMs); } }
  for (const t in T) for (const k in T[t]) T[t][k] = `${T[t][k]} (${perMatch(T[t][k], k.endsWith("pro"))})`; console.table(T); for (const k in cs) for (const g in cs[k]) console.log("counter-strafe mediana gracza", k, g, med(cs[k][g]), "ms, n graczy", cs[k][g].length);
  await db.$disconnect(); })();
