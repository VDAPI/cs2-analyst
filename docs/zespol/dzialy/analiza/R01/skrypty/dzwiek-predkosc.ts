/* eslint-disable */
// @ts-nocheck
// Czy velX/Y/Z w RoundTicks zgadza się z przesunięciem pozycji? I velX/Y w ShotEvent?
import { loadMatches, prisma, T, sp, maxS } from "./dzwiek-lib";
const q = (a: number[], p: number) => { const s = [...a].sort((x, y) => x - y); return s[Math.floor((s.length - 1) * p)]?.toFixed(2); };
(async () => {
  for (const m of await loadMatches()) {
    const ratio: number[] = [], rz: number[] = [], shot: number[] = [], gap = new Map<number, number>(), knife: number[] = [], knifePos: number[] = []; let maxShot = 0;
    for (const r of m.rounds) {
      for (let k = 1; k < r.frames.length; k++) {
        const dt = r.frames[k].tick - r.frames[k - 1].tick; gap.set(dt, (gap.get(dt) ?? 0) + 1);
        for (const [id, p] of r.index[k]) {
          const o = r.index[k - 1].get(id); if (!o?.isAlive || !p.isAlive) continue;
          const real = Math.hypot(p.x - o.x, p.y - o.y) / (dt / T);
          if (real > 60 && real < 400) ratio.push(sp(p) / real);
          const zr = (p.z - o.z) / (dt / T); if (Math.abs(zr) > 60 && Math.abs(zr) < 500) rz.push(p.velZ / zr);
          if (/nife|aram|ayonet|Dagger/.test(p.weapon)) { knife.push(sp(p)); knifePos.push(real); }
        }
      }
      for (const s of r.shots) {
        const k = r.frames.findIndex((f) => f.tick >= s.tick); if (k < 1) continue;
        const a = r.index[k - 1].get(s.steamId), b = r.index[k].get(s.steamId); if (!a || !b) continue;
        const real = Math.hypot(b.x - a.x, b.y - a.y) / ((r.frames[k].tick - r.frames[k - 1].tick) / T);
        const v = Math.hypot(s.velX, s.velY); maxShot = Math.max(maxShot, v);
        if (real > 60 && real < 400) shot.push(v / real);
      }
    }
    console.log(m.map, m.src, "odstęp klatek", JSON.stringify([...gap].sort((a, b) => b[1] - a[1]).slice(0, 3)), "| vel2d/przesunięcie p10/50/90", q(ratio, .1), q(ratio, .5), q(ratio, .9), "| velZ/przesunięcieZ", q(rz, .1), q(rz, .5), q(rz, .9), "| nóż p99 vel", q(knife, .99), "z pozycji", q(knifePos, .99), "| ShotEvent vel/przesunięcie", q(shot, .1), q(shot, .5), q(shot, .9), "n", shot.length, "max", maxShot.toFixed(0));
  }
  await prisma.$disconnect();
})();
