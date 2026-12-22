/* eslint-disable */
// @ts-nocheck
// Kto kogo „widzi” pierwszy wg gry oraz ile pojedynków zaczyna się przed oznaczeniem
import { load, prisma, at, seesI, normalizeWeapon } from "./aim-lib";
(async () => { const { rounds } = await load(); let n = 0, late = 0, eF = 0, none = 0, later = 0, noneN = 0;
  for (const r of rounds) { const last = new Map<string, number>(); for (const d of r.dmg) { if (!d.attackerSteamId || !normalizeWeapon(d.weapon)) continue; const i = at(r, d.tick), a = r.frames[i]?.m.get(d.attackerSteamId), v = r.frames[i]?.m.get(d.victimSteamId); if (!a || !v || a.team === v.team) continue; const k = [d.attackerSteamId, d.victimSteamId].sort().join(); const p = last.get(k); last.set(k, d.tick); if (p != null && d.tick - p <= 192) continue; 
    n++; const A = d.attackerSteamId, V = d.victimSteamId; const s = (j: number) => seesI(r, j, A, V); let seen = false; for (let j = Math.max(0, i - 1); j <= i + 2; j++) if (s(j)) seen = true; if (!seen) { none++; let l = false; for (let j = i + 3; j <= i + 8; j++) if (s(j)) l = true; if (l) later++; } } }
  console.log(`pojedynki (pierwsze trafienie, strona atakującego): ${n}; atakujący „nie widział” celu wg okna detektora: ${none} (${Math.round(none / n * 100)}%), z tego oznaczony dopiero 0,2–0,5 s po trafieniu: ${later}`);
  await prisma.$disconnect(); })();
