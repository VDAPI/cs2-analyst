/* eslint-disable */
// @ts-nocheck
import { PrismaClient } from "@prisma/client";
import { loadTacticsInput } from "@/lib/analysis/persist-tactics";
import { freezeEndTick } from "@/lib/analysis/tactics";
const db = new PrismaClient();
async function main() {
  const id = "cmxz32dfj00037d932xlfik5c";
  const inp = (await loadTacticsInput(db, id))!;
  for (const r of inp.rounds) {
    const fe = freezeEndTick(r, inp.tickRate);
    const out: string[] = [];
    for (const p of inp.players) {
      let d = 0, prev: any = null, last = fe, yaw = 0;
      for (const f of r.frames) { if (f.tick < fe) continue; const q: any = f.players.find((x) => x.steamId === p.steamId); if (!q?.isAlive) break; if (prev) { d += Math.hypot(q.x - prev.x, q.y - prev.y); yaw += Math.abs(q.yaw - prev.yaw) > 0.5 ? 1 : 0; } prev = q; last = f.tick; }
      out.push(`${p.name.slice(0, 9)}:${Math.round(d)}u/${Math.round((last - fe) / inp.tickRate)}s/y${yaw}`);
    }
    console.log(`r${r.number} fe+${Math.round((fe - r.startTick) / inp.tickRate)}s dl ${Math.round((r.endTick - fe) / inp.tickRate)}s ${out.join(" ")}`);
  }
  await db.$disconnect();
}
main();
