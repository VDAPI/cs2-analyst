/* eslint-disable */
// @ts-nocheck
// Przelicza probki norm z predkoscia klatek podzielona przez 4 (blad x4) i porownuje z dzisiejszymi. Tylko odczyt.
import { PrismaClient } from "@prisma/client";
import { loadMechanicsInput } from "@/lib/analysis/persist-mechanics";
import { loadAimInput } from "@/lib/analysis/persist-aim";
import { loadTacticsInput } from "@/lib/analysis/persist-tactics";
import { loadUtilityInput } from "@/lib/analysis/persist-utility";
import { buildNormSamples } from "@/lib/norms/build";
import { analyzeAim } from "@/lib/analysis/aim";
import { analyzeMovement } from "@/lib/analysis/movement";
import { writeFileSync } from "node:fs";
const db = new PrismaClient();
async function main() {
  const mm: any[] = await db.$queryRawUnsafe(`select * from mm order by src, id`);
  const res: any[] = [];
  for (const m of mm) {
    const places = await db.mapPlaceCell.findMany({ where: { map: m.map }, select: { cx: true, cy: true, cz: true, place: true, count: true } });
    const pl = await db.matchPlayer.findMany({ where: { matchId: m.id } });
    for (const fix of [false, true]) {
      const inp: any = { mechanics: await loadMechanicsInput(db, m.id), aim: await loadAimInput(db, m.id), tactics: await loadTacticsInput(db, m.id), utility: await loadUtilityInput(db, m.id) };
      if (fix) { const seen = new WeakSet(); for (const x of Object.values(inp) as any[]) for (const r of x.rounds) for (const f of r.frames) for (const p of f.players) { if (seen.has(p)) continue; seen.add(p); p.velX /= 4; p.velY /= 4; if (p.velZ != null) p.velZ /= 4; } }
      const s = buildNormSamples({ map: m.map, pro: m.src === "pro", players: pl.map((p) => ({ steamId: p.steamId, team: p.team as any, rank: null })), ...inp, places } as any).filter((x) => x.side === "all");
      for (const x of s) res.push({ fix, src: m.src, matchId: m.id, steamId: x.steamId, metrics: x.metrics, role: x.role });
      const c: Record<string, number> = {}; for (const p of analyzeAim(inp.aim)) for (const mo of p.moments as any[]) c[mo.type] = (c[mo.type] ?? 0) + 1;
      for (const p of analyzeMovement(inp.mechanics)) for (const mo of (p.moments as any[])) c["ruch:" + (mo.type ?? mo.kind)] = (c["ruch:" + (mo.type ?? mo.kind)] ?? 0) + 1;
      console.log(m.src, m.map, fix ? "PO /4 " : "DZIS  ", JSON.stringify(c));
    }
  }
  writeFileSync("/home/user/audit/skrypty/role-v4-probki.json", JSON.stringify(res));
  await db.$disconnect();
}
main();
