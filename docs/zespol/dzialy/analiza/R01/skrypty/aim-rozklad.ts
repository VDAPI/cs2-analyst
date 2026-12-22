/* eslint-disable */
// @ts-nocheck
import { load, prisma, at, aimError, seesI, normalizeWeapon } from "./aim-lib";
import { feat, wiped } from "./aim-cechy";
const pc = (n: number, d: number) => `${n}/${d} (${Math.round((n / d) * 100)}%)`;
(async () => { const { fs, rOf, rounds } = await load();
  for (const g of ["pro", "pub"]) { const xs = fs.filter((f) => f.type === "dry_peek" && (rOf(f).src === "pro") === (g === "pro")).map((f) => ({ f, r: rOf(f), x: feat(rOf(f), f) }));
    const n = xs.length, c = (p: (a: (typeof xs)[0]) => boolean) => pc(xs.filter(p).length, n);
    console.log(`dry_peek ${g} n=${n}`, "\n realna prędkość <50% max:", c((a) => a.x.vShare < 0.5), "| droga <30u/s w 0,5 s:", c((a) => a.x.pH < 30), "| wróg pokonał więcej drogi:", c((a) => a.x.pE > a.x.pH), "| wróg stał (<30u/s):", c((a) => a.x.pE < 30), "| wróg oślepiony:", c((a) => a.x.eBlind > 0.3), "| ja oślepiony:", c((a) => a.x.hBlind > 0.3), "| odegrany ≤3s:", c((a) => a.x.traded), "| inna walka ≤2s:", c((a) => a.x.other), "| ostatni żywy:", c((a) => a.x.alone), "| AWP w ręku:", c((a) => a.x.h.weapon === "AWP"), "| wróg AWP:", c((a) => a.x.e?.weapon === "AWP"), "| zabił najpierw kogoś ≤3s:", c((a) => a.r.kills.some((k: any) => k.attackerSteamId === a.f.steamId && k.tick < a.f.tick && k.tick > a.f.tick - 192)));
    const dup = new Map<string, number>(); for (const a of xs) dup.set(a.f.steamId + a.r.id, (dup.get(a.f.steamId + a.r.id) ?? 0) + 1); console.log(" duplikaty gracz+runda:", [...dup.values()].filter((v) => v > 1).length);
    const deaths = rounds.filter((r) => (r.src === "pro") === (g === "pro")).reduce((s, r) => s + r.kills.length, 0); console.log(" śmierci w meczach:", deaths, "→ dry_peek =", pc(n, deaths)); }
  // śmierć bez X: ofiara ostatniego killa rundy dalej „żyje”
  let last = 0, ghost = 0, mid = 0, midG = 0; for (const r of rounds) for (const k of r.kills) { const j = at(r, k.tick + 24); if (r.frames[j].tick < k.tick + 8) continue; const alive = !!r.frames[j].m.get(k.victimSteamId)?.isAlive; if (wiped(r, k.tick)) { last++; if (alive) ghost++; } else { mid++; if (alive) midG++; } }
  console.log("ofiara dalej isAlive 0,1-0,4 s po śmierci: ostatni kill rundy", pc(ghost, last), "inne", pc(midG, mid));
  const rl = fs.filter((f) => f.type === "reload"); console.log("reload po wybiciu wrogów:", rl.filter((f) => wiped(rOf(f), f.tick)).length, "/", rl.length);
  const of = fs.filter((f) => f.type === "overflick").map((f) => (f.values as any)[0].value).sort((a: number, b: number) => a - b); console.log("overflick wartości", of.join(","));
  await prisma.$disconnect(); })();
