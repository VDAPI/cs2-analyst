/* eslint-disable */
// @ts-nocheck
import { load, prisma, at, seesI } from "./aim-lib"; import { feat, path } from "./aim-cechy"; import { readFileSync } from "node:fs";
const V = { ...JSON.parse(readFileSync(__dirname + "/aim-werdykty.json", "utf8")), ...JSON.parse(readFileSync(__dirname + "/aim-werdykty-kontrola.json", "utf8")) };
(async () => { const { fs, rOf, pr } = await load(); const xs = fs.filter((f) => f.type === "dry_peek").map((f) => { const r = rOf(f), x = feat(r, f), H = f.steamId, E = f.targetSteamId!; let c = x.i; for (let k = x.i; k >= Math.max(0, x.i - 8); k--) if (seesI(r, k, E, H)) c = k; const s = r.shots.find((s: any) => s.steamId === E && s.tick >= f.tick - 32 && s.tick <= f.tick); if (s) c = Math.min(c, at(r, s.tick)); const refrag = r.kills.some((k: any) => k.attackerSteamId === E && k.tick >= f.tick - 96 && k.tick <= f.tick); return { f, r, x, h: path(r, c, H, 8) * 2, e: path(r, c, E, 8) * 2, refrag, g: r.src === "pro" ? "pro" : "pub" }; });
  if (process.argv[2] === "l") for (const a of xs.filter((a) => V[a.f.id])) console.log(V[a.f.id].padEnd(10), a.f.id, "h", a.h.toFixed(0), "e", a.e.toFixed(0), "v", a.x.vShare.toFixed(2), "other", a.x.other, "trade", a.x.traded, "alone", a.x.alone, "refrag", a.refrag, "bl", a.x.eBlind.toFixed(1));
  const R: Record<string, (a: (typeof xs)[0]) => boolean> = {
    A_predkosc: (a) => a.x.vShare >= 0.5,
    ruch: (a) => a.h >= 60 && a.e <= 0.5 * a.h,
    ruch_bezTrade: (a) => a.h >= 60 && a.e <= 0.5 * a.h && !a.x.traded && !a.refrag && a.x.eBlind <= 0.3,
    ruch60: (a) => a.h >= 60 && a.e <= 0.6 * a.h && !a.x.traded && !a.refrag && a.x.eBlind <= 0.3,
    stoi60: (a) => a.h >= 60 && a.e <= 60 && !a.x.traded && !a.refrag && a.x.eBlind <= 0.3,
    ruch_bezTrade_bezWalki: (a) => a.h >= 60 && a.e <= 0.5 * a.h && !a.x.traded && !a.refrag && a.x.eBlind <= 0.3 && !a.x.other,
    ruch_bezTrade_nieSam: (a) => a.h >= 60 && a.e <= 0.5 * a.h && !a.x.traded && !a.refrag && a.x.eBlind <= 0.3 && !a.x.alone };
  for (const [k, fn] of Object.entries(R)) { const o = xs.filter(fn), n = (g: string) => o.filter((a) => a.g === g).length, c = (w: string) => o.filter((a) => V[a.f.id] === w).length + "/" + xs.filter((a) => V[a.f.id] === w).length; console.log(k.padEnd(24), "pub", ((n("pub") / pr.pub) * 24 * 10 / 10).toFixed(2), n("pub"), "pro", ((n("pro") / pr.pro) * 24).toFixed(2), n("pro"), "| P", c("prawdziwy"), "W", c("watpliwy"), "F", c("falszywy")); }
  if (process.argv[3]) console.log(xs.filter(R[process.argv[3]]).filter((a) => !V[a.f.id]).map((a) => a.f.id).join(" "));
  await prisma.$disconnect(); })();
