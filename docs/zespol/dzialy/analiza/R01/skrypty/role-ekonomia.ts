/* eslint-disable */
// @ts-nocheck
// Werdykty (nadane recznie po przejrzeniu zapisow) + symulacja regul ekonomii.
import { PrismaClient } from "@prisma/client";
import { writeFileSync } from "node:fs";
import { loadTacticsInput } from "@/lib/analysis/persist-tactics";
import { freezeEndTick } from "@/lib/analysis/tactics";
const db = new PrismaClient();
const F = "falszywy", W = "watpliwy", P = "prawdziwy";
const force: Record<string, [string, string]> = {
  "esea|14": [F, "zwykły zakup po wygranej pistoletówce; średnią zaniża trener (0 $) liczony jako gracz"],
  "faceit|14": [F, "lekkie eco po pistoletówce; w następnej rundzie 3900 $ na gracza i wygrana"],
  "faceit|17": [F, "4 z 5 miało karabiny (4200–5100 $): to pełny zakup T, nie force"],
  "pro de_inferno|14": [W, "force po przegranej pistoletówce: standardowa decyzja drużyny"],
  "pro de_mirage|4": [W, "3 karabiny + 2 słabe zakupy przy 0:3 i wysokim bonusie za porażki: decyzja do dyskusji"],
  "pro de_mirage|17": [P, "drugi połowiczny zakup z rzędu; save dawał pełny zakup na meczbola rywala"],
  "pro de_nuke|5": [F, "zakup karabinów po wygranej rundzie, nie force"],
  "pro de_nuke|14": [W, "force po pistoletówce z plantem: standardowa decyzja drużyny"],
  "valve|4": [F, "kupił jako jedyny; reszta drużyny miała 3700–7450 $ i nie kupiła"],
  "valve|9": [F, "drużyna ma średnio ok. 11 tys. $: brak zakupu, nie force"],
  "valve|10": [F, "drużyna ma tysiące $ w zapasie: brak zakupu, nie force"],
  "valve|11": [F, "drużyna ma tysiące $ w zapasie: brak zakupu, nie force"],
};
const D: Record<string, [string, string]> = {
  "esea|2|Crisp": [F, "AWPer odkłada na AWP po wygranej pistoletówce (AWP w następnej rundzie)"], "esea|12|-jason": [F, "karabin, pancerz, komplet granatów: nie było co kupić"], "esea|12|sacrificeee": [F, "karabin, pancerz, komplet granatów"],
  "faceit|3|Zoob1119": [W, "SSG 08 z kompletem granatów przy 3700 $: mógł wziąć M4, ale odkładał"], "faceit|3|laiq__": [F, "AK, pancerz, 4 granaty"], "faceit|3|daMAGE_RYU": [F, "AK, pancerz, 4+ granaty"], "faceit|6|Aposthrophe-": [W, "MP9 z kompletem przy 4550 $; w następnej rundzie AWP"],
  "faceit|7|daMAGE_RYU": [F, "kupił M4A1-S po zakończeniu freeze; pomiar złapał 400 $"], "faceit|8|daMAGE_RYU": [F, "kupił M4A1-S po zakończeniu freeze; pomiar złapał 200 $"], "faceit|7|babaya0310": [F, "karabin, pancerz, 4 granaty"], "faceit|9|oh-_-": [F, "drużyna na eco, AWPer odkłada (AWP w następnej)"], "faceit|10|babaya0310": [F, "M4, pancerz, komplet granatów"], "faceit|12|daMAGE_RYU": [F, "sprzęt 6300 $, komplet"], "faceit|24|cntoz": [F, "AK, pancerz, 4 granaty"], "faceit|25|daMAGE_RYU": [F, "dogrywka, AK, pancerz, 4 granaty"],
  "faceit|27|kzri": [F, "dogrywka, komplet sprzętu"], "faceit|27|siroitora777": [F, "dogrywka, komplet sprzętu"], "faceit|27|oh-_-": [F, "dogrywka, AWP i komplet"], "faceit|27|entozs": [F, "dogrywka, AWP i komplet"], "faceit|27|cntoz": [F, "dogrywka, komplet sprzętu"], "faceit|28|daMAGE_RYU": [F, "M4, pancerz, 3 granaty: brakowało HE za 300 $"], "faceit|29|kzri": [F, "AK, pancerz 100, 4 granaty"], "faceit|30|daMAGE_RYU": [F, "komplet sprzętu"], "faceit|30|Aposthrophe-": [F, "komplet sprzętu"],
  "pro|6|xiELO": [F, "cała drużyna na eco"], "pro|12|HUASOPEEK": [F, "komplet sprzętu"], "pro|12|HObbit": [F, "komplet sprzętu, 6400 $ nie dało się wydać"], "pro|12|luchov": [F, "komplet sprzętu"], "pro|12|dgt": [F, "komplet sprzętu"], "pro|16|HObbit": [W, "Galil z kompletem granatów przy 4050 $: mógł mieć AK"], "pro|8|s1zzi": [F, "cała drużyna na eco, AWPer odkłada"], "pro|12|mezii": [F, "komplet sprzętu"], "pro|12|apEX": [F, "komplet sprzętu"],
  "pro|3|history": [F, "cała drużyna na eco"], "pro|4|max": [W, "FAMAS z kompletem granatów przy 4850 $: mógł mieć M4"], "pro|16|dav1deuS": [F, "runda-widmo: przerwana i cofnięta, zginął przy restarcie"], "pro|24|max": [F, "to nie ostatnia runda połowy (numery +1 po rundzie-widmie)"], "pro|24|dgtgod": [F, "to nie ostatnia runda połowy (numery +1)"], "pro|24|meyern": [F, "to nie ostatnia runda połowy (numery +1)"],
};
const V: Record<string, Record<number, [string, string]>> = {
  Dren: { 3: [P, "4550 $ i sam pistolet"], 5: [P, "3850 $ i sam pistolet"], 6: [P, "7250 $ i sam pistolet"], 7: [W, "stał w miejscu całą rundę (AFK)"], 8: [P, "10700 $, granaty i Deagle zamiast karabinu"], 9: [P, "13400 $ i sam pistolet z granatami"], 12: [F, "komplet sprzętu 5900 $"] },
  "21happyend": { 3: [W, "prawie się nie ruszał (AFK)"], 4: [P, "ponad 5 tys. $ i Deagle"], 5: [P, "7800 $ i Deagle"], 6: [P, "11200 $ i Deagle"], 7: [P, "11250 $ i Deagle"], 8: [P, "12950 $ i Deagle"], 10: [P, "9650 $, brak smoke i flasha"], 12: [P, "7400 $ w ostatniej rundzie połowy, brak smoke i flasha"] },
  "21airo": Object.fromEntries([4, 5, 6, 7, 8, 10, 11, 12].map((r) => [r, [W, "gracz AFK: zero ruchu i strzałów"] as [string, string]])),
  "𝙟𝙆.": { 3: [W, "AFK"], 4: [W, "AFK"], 5: [W, "AFK"], 6: [F, "kupił AWP po zakończeniu freeze"], 7: [P, "AWP bez pancerza przy 7650 $"], 8: [W, "AFK"], 9: [F, "kupił AWP po zakończeniu freeze"], 10: [P, "AWP bez pancerza przy 8500 $"], 11: [W, "AFK"], 12: [W, "AFK"] },
  bargota22: { 4: [P, "3700 $ i sam pistolet"], 5: [F, "kupił M4A4 i komplet po zakończeniu freeze"], 6: [F, "kupił AWP po zakończeniu freeze"], 7: [P, "4050 $ i sam pistolet"], 8: [F, "kupił AWP po zakończeniu freeze"], 12: [F, "miał AWP, pancerz i flash: pomiar pokazał 200 $"] },
  "♨GlouGlouV2♨": { 4: [P, "7400 $, brak HE i mołotowa"], 8: [P, "16000 $, jeden granat"], 10: [P, "14500 $, brak HE i mołotowa"] },
};
async function main() {
  const mm: any[] = await db.$queryRawUnsafe(`select * from mm order by src, id`);
  const rows: any[] = [];
  for (const m of mm) {
    const inp = (await loadTacticsInput(db, m.id))!;
    const rounds = await db.round.findMany({ where: { matchId: m.id }, include: { players: true, kills: true }, orderBy: { number: "asc" } });
    const pl = await db.matchPlayer.findMany({ where: { matchId: m.id } });
    const coach = new Set(pl.filter((p) => rounds.every((r) => (r.players.find((q) => q.steamId === p.steamId)?.equipValue ?? 0) === 0)).map((p) => p.steamId));
    const fs = await db.finding.findMany({ where: { matchId: m.id, type: { in: ["bad_force", "no_drop", "death_with_money"] } }, orderBy: [{ roundNumber: "asc" }] });
    for (const f of fs) {
      const me = pl.find((p) => p.steamId === f.steamId)!, r = rounds.find((x) => x.number === f.roundNumber)!, nx = rounds.find((x) => x.number === f.roundNumber + 1), pv = rounds.find((x) => x.number === f.roundNumber - 1);
      const e = (x: any, id: string) => x?.players.find((q: any) => q.steamId === id) ?? { equipValue: 0, money: 0 };
      const team = pl.filter((p) => p.team === me.team && !coach.has(p.steamId)); const avg = (g: (q: any) => number, l = team) => l.reduce((s, p) => s + g(e(r, p.steamId)), 0) / l.length;
      const ti = inp.rounds.find((x) => x.number === f.roundNumber)!; const fe = freezeEndTick(ti, 64); const side = ti.frames.find((x) => x.tick >= fe)?.players.find((q) => q.steamId === f.steamId)?.team;
      let v: [string, string] | undefined, zostaje = false;
      if (f.type === "no_drop") v = [F, "„kolega bez broni” to trener drużyny w slocie obserwatora"];
      else if (f.type === "bad_force") {
        v = force[`${m.src}|${f.roundNumber}`] ?? force[`${m.src} ${m.map}|${f.roundNumber}`];
        const pside = inp.rounds.find((x) => x.number === f.roundNumber - 1)?.frames.at(-1)?.players.find((q) => q.steamId === f.steamId)?.team;
        zostaje = !!pv && pv.winner !== pside && ![2, 14].includes(f.roundNumber) && avg((q) => q.equipValue) < 3500 && avg((q) => q.money) < 1000;
      } else {
        v = D[`${m.src}|${f.roundNumber}|${me.name}`] ?? V[me.name]?.[f.roundNumber];
        const q = e(r, f.steamId), n = e(nx, f.steamId); const inv = ((r.kills.find((k) => k.victimSteamId === f.steamId)?.victimInventory as string[]) ?? []); const gun = inv.some((w) => /AK-47|M4A|AWP|Galil|FAMAS|AUG|SG 553/.test(w));
        const late = gun && q.equipValue < 1800; const others = team.filter((p) => p.steamId !== f.steamId);
        let d = 0, prev: any = null; for (const x of ti.frames) { if (x.tick < fe) continue; const a = x.players.find((z) => z.steamId === f.steamId); if (!a?.isAlive) break; if (prev) d += Math.hypot(a.x - prev.x, a.y - prev.y); prev = a; }
        zostaje = q.money >= 3000 && q.equipValue < 4000 && !late && d > 300 && avg((z) => z.money + z.equipValue, others) >= 4500; void n;
      }
      if (!v) throw new Error(`brak werdyktu ${m.src} ${f.roundNumber} ${me.name} ${f.type}`);
      rows.push({ id: f.id, typ: f.type, src: m.src, map: m.map, runda: f.roundNumber, gracz: me.name, strona: side, werdykt: v[0], powod: v[1], zostaje, druzyna: `${m.id}|${me.team}|${f.roundNumber}` });
    }
  }
  const pr: Record<string, number> = { pro: 660, pub: 639 }; const per = (n: number, g: string) => ((n * 24) / pr[g]).toFixed(2);
  for (const t of ["bad_force", "death_with_money", "no_drop"]) {
    const x = rows.filter((r) => r.typ === t); const c = (l: any[], w: string) => l.filter((r) => r.werdykt === w).length;
    for (const g of ["pro", "pub", "pub bez valve"]) { const l = x.filter((r) => (g === "pro" ? r.src === "pro" : g === "pub" ? r.src !== "pro" : r.src !== "pro" && r.src !== "valve")); const z = l.filter((r) => r.zostaje); console.log(t, g, "n", l.length, "P/W/F", c(l, P), c(l, W), c(l, F), "| po regule n", z.length, "P/W/F", c(z, P), c(z, W), c(z, F), g !== "pub bez valve" ? `| na mecz ${per(l.length, g)} -> ${per(z.length, g)}` : ""); }
    console.log("   decyzji druzyny:", new Set(x.map((r) => r.druzyna)).size, "w tym po regule", new Set(x.filter((r) => r.zostaje).map((r) => r.druzyna)).size);
  }
  writeFileSync("/home/user/audit/skrypty/role-ekonomia-wyniki.json", JSON.stringify(rows, null, 1));
  // chwile do obrazkow
  for (const [mid, rn, name] of [["cmxz32iwi00037dam0y634042", 13, "ropz"], ["cmxz32iwi00037dam0y634042", 14, "ropz"], ["cmxz32iwi00037dam0y634042", 15, "ropz"], ["cmxz32iwi00037dam0y634042", 16, "ropz"], ["cmxz32iwi00037dam0y634042", 17, "ropz"], ["cmxz32iwi00037dam0y634042", 18, "ropz"], ["cmxz32iwi00037dam0y634042", 5, "mezii"], ["cmxz32iwi00037dam0y634042", 9, "mezii"], ["cmxz2zv2600037dx88p6nwljh", 18, "meyern"], ["cmxz2zv2600037dx88p6nwljh", 21, "meyern"]] as const) {
    const inp = (await loadTacticsInput(db, mid))!; const p = inp.players.find((x: any) => x.name === name)!; const r = inp.rounds.find((x) => x.number === rn)!; const t = freezeEndTick(r, 64) + 20 * 64; const f = r.frames.reduce((b, x) => (Math.abs(x.tick - t) < Math.abs(b.tick - t) ? x : b)); const a = f.players.find((x) => x.steamId === p.steamId)!; const near = Math.min(...f.players.filter((x) => x.steamId !== p.steamId && x.team === a.team && x.isAlive).map((x) => Math.hypot(x.x - a.x, x.y - a.y, x.z - a.z))); console.log(name, mid, p.steamId, "r", rn, "tick", f.tick, a.team, (a as any).weapon, "zywy", a.isAlive, "najblizszy", Math.round(near));
  }
  await db.$disconnect();
}
main();
