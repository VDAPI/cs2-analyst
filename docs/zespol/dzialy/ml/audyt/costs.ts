// Per-kill death cost with the app's own impact code, for several models.
import { readFileSync, writeFileSync, readdirSync } from "fs";
import path from "path";
import { buildRoundContext, trainableRound, usableRound, playersAt, type WpMatch } from "@/lib/winprob/features";
import { findingImpact } from "@/lib/winprob/impact";
import { PRIOR_MODEL } from "@/lib/winprob/prior";
import type { WinProbModelSpec } from "@/lib/winprob/model";

const [src, listFile, out, ...modelFiles] = process.argv.slice(2);
const models: Record<string, WinProbModelSpec> = { prior: PRIOR_MODEL };
for (const mf of modelFiles) models[path.basename(mf, ".json")] = JSON.parse(readFileSync(mf, "utf8"));
const ids = new Set(readFileSync(listFile, "utf8").split("\n").filter(Boolean));
const rows: unknown[] = [];
for (const f of readdirSync(src)) {
  const id = f.replace(".json", "");
  if (!ids.has(id)) continue;
  const m = JSON.parse(readFileSync(path.join(src, f), "utf8")) as WpMatch & { id: string; map: string };
  for (const round of m.rounds) {
    const ctx = buildRoundContext(round, m.tickRate, m.sites);
    if (!usableRound(ctx)) continue;
    const trainable = trainableRound(ctx);
    const kills = [...round.kills].sort((a, b) => a.tick - b.tick);
    kills.forEach((k, i) => {
      const side = ctx.sideOf.get(k.victimSteamId);
      if (!side) return;
      if (ctx.deathTick.get(k.victimSteamId) !== k.tick) return;
      const before = playersAt(ctx, k.tick, { revive: [k.victimSteamId] });
      const own = before.filter((p) => p.side === side && p.alive).length;
      const enemy = before.filter((p) => p.side !== side && p.alive).length;
      const planted = ctx.plant != null && ctx.plant.tick <= k.tick ? 1 : 0;
      const costs: Record<string, number | null> = {};
      for (const [name, model] of Object.entries(models)) {
        const imp = findingImpact(
          { type: "untraded_death", steamId: k.victimSteamId, roundNumber: round.number, tick: k.tick, targetSteamId: k.attackerSteamId },
          ctx,
          model
        );
        costs[name] = imp ? Math.round((imp.after - imp.before) * 1000) / 10 : null;
        if (imp && name === "prior") costs.prior_before = Math.round(imp.before * 1000) / 10;
      }
      rows.push({
        match: id, map: m.map, round: round.number, tick: k.tick, side, own, enemy, planted,
        first: i === 0 ? 1 : 0, t: Math.round((k.tick - ctx.freezeEnd) / m.tickRate),
        winner: round.winner, reason: round.winReason, trainable, teamkill: ctx.sideOf.get(k.attackerSteamId) === side ? 1 : 0,
        equip: ctx.round.equip[k.victimSteamId] ?? 0, ...costs,
      });
    });
  }
}
writeFileSync(out, JSON.stringify(rows));
console.log(rows.length, "kills");
