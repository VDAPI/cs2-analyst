/**
 * Dział Analiza, narzędzie audytu (nie kod aplikacji).
 * Rysuje moment z bazy do PNG: radar, gracze, ślady ruchu 3 s, kierunek wzroku, kto kogo widzi.
 *
 *   npx tsx --tsconfig tsconfig.json docs/zespol/dzialy/analiza/narzedzia/moment.ts <findingId> <out.png> [--before 3] [--after 1.5] [--zoom 2.2] [--title "..."]
 *   npx tsx ... moment.ts --match <matchId> --round <n> --tick <t> --player <steamId> <out.png>
 *
 * Opcje: --bright 1.35 (jasność radaru), --cx/--cy (środek kadru, współrzędne gry), --mark "x,y,promień_u,podpis,#kolor;…" (np. ogień).
 *
 * Bohater = fiolet z obwódką limonki, cel (targetSteamId) = czerwona obwódka. Kółko pełne = żyje, X = martwy.
 * Mała kropka nad graczem = widziany przez wroga (spotting gry). Kreska = kierunek wzroku.
 */
import { PrismaClient } from "@prisma/client";
import sharp from "sharp";
import { join } from "node:path";
import { decodeRoundTicks } from "../../../../../src/lib/replay/round-ticks";
import { getMapConfig } from "../../../../../src/lib/utils/maps";

const a = process.argv.slice(2);
const opt = (k: string, d?: string) => { const i = a.indexOf(k); return i >= 0 ? a[i + 1] : d; };
const pos = a.filter((x, i) => !x.startsWith("--") && !a[i - 1]?.startsWith("--"));

async function main() {
  const prisma = new PrismaClient();
  let matchId: string, roundNumber: number, tick: number, hero: string, target: string | null = null, title = opt("--title", "") ?? "";
  if (opt("--match")) {
    matchId = opt("--match")!; roundNumber = Number(opt("--round")); tick = Number(opt("--tick")); hero = opt("--player")!;
  } else {
    const f = await prisma.finding.findUniqueOrThrow({ where: { id: pos[0] } });
    matchId = f.matchId; roundNumber = f.roundNumber; tick = f.tick; hero = f.steamId; target = f.targetSteamId;
    if (!title) title = `${f.type} · runda ${f.roundNumber} · ${f.detail}`;
  }
  const out = opt("--match") ? pos[0] : pos[1];
  const before = Number(opt("--before", "3")) * 64, after = Number(opt("--after", "1.5")) * 64;
  const match = await prisma.match.findUniqueOrThrow({ where: { id: matchId } });
  const round = await prisma.round.findFirstOrThrow({ where: { matchId, number: roundNumber }, include: { ticks: true } });
  if (!round.ticks) throw new Error("no RoundTicks");
  const frames = decodeRoundTicks({ ...round.ticks, data: new Uint8Array(round.ticks.data) });
  const win = frames.filter((fr) => fr.tick >= tick - before && fr.tick <= tick + after);
  const now = win.reduce((b, fr) => (Math.abs(fr.tick - tick) < Math.abs(b.tick - tick) ? fr : b), win[0]);
  const kills = await prisma.kill.findMany({ where: { roundId: round.id, tick: { gte: tick - before, lte: tick + after } } });
  const cfg = getMapConfig(match.map)!;
  const S = 1024;
  const raw = (x: number, y: number) => ({ x: ((x - cfg.posX) / cfg.scale) * (S / cfg.width), y: ((cfg.posY - y) / cfg.scale) * (S / cfg.height) });
  const hp = now.players.find((p) => p.steamId === hero);
  const Z = Math.max(1, Number(opt("--zoom", "2.2")));
  const side = Math.round(S / Z);
  const hc = opt("--cx") ? raw(Number(opt("--cx")), Number(opt("--cy"))) : hp ? raw(hp.x, hp.y) : { x: S / 2, y: S / 2 };
  const clamp = (v: number) => Math.round(Math.max(0, Math.min(S - side, v - side / 2)));
  const ox = clamp(hc.x), oy = clamp(hc.y);
  const w2c = (x: number, y: number) => { const c = raw(x, y); return { x: (c.x - ox) * (S / side), y: (c.y - oy) * (S / side) }; };
  const team = hp?.team;
  let svg = "";
  for (const p of now.players) {
    const trail = win.filter((fr) => fr.tick <= tick).map((fr) => fr.players.find((q) => q.steamId === p.steamId)).filter((q) => q && q.isAlive) as typeof now.players;
    const col = p.team === "CT" ? "#5AA9FF" : "#FFC23D";
    if (trail.length > 1) svg += `<polyline fill="none" stroke="${col}" stroke-opacity="0.45" stroke-width="${p.steamId === hero ? 4 : 2}" points="${trail.map((q) => { const c = w2c(q.x, q.y); return `${c.x.toFixed(1)},${c.y.toFixed(1)}`; }).join(" ")}"/>`;
  }
  for (const k of kills) {
    const c = w2c(k.victimPosX, k.victimPosY);
    svg += `<g stroke="#FF4D6A" stroke-width="4"><line x1="${c.x - 9}" y1="${c.y - 9}" x2="${c.x + 9}" y2="${c.y + 9}"/><line x1="${c.x - 9}" y1="${c.y + 9}" x2="${c.x + 9}" y2="${c.y - 9}"/></g>`;
  }
  for (const mk of (opt("--mark") ?? "").split(";").filter(Boolean)) {
    const [mx, my, ru, label, color] = mk.split(",");
    const c = w2c(Number(mx), Number(my)), r = (Number(ru) / cfg.scale) * (S / side);
    svg += `<circle cx="${c.x}" cy="${c.y}" r="${r}" fill="${color}" fill-opacity="0.3" stroke="${color}" stroke-width="4"/><text x="${c.x}" y="${c.y - r - 8}" text-anchor="middle" font-family="DejaVu Sans" font-weight="bold" font-size="22" fill="${color}" stroke="#08070D" stroke-width="4" paint-order="stroke">${esc(label)}</text>`;
  }
  for (const p of now.players) {
    if (!p.isAlive) continue;
    const c = w2c(p.x, p.y);
    const col = p.team === "CT" ? "#5AA9FF" : "#FFC23D";
    const isHero = p.steamId === hero, isT = p.steamId === target;
    const r = isHero ? 13 : 9;
    const yaw = (p.yaw * Math.PI) / 180;
    svg += `<line x1="${c.x}" y1="${c.y}" x2="${c.x + Math.cos(yaw) * 34}" y2="${c.y - Math.sin(yaw) * 34}" stroke="${col}" stroke-width="3"/>`;
    svg += `<circle cx="${c.x}" cy="${c.y}" r="${r}" fill="${isHero ? "#9B6BFF" : col}" stroke="${isHero ? "#C6FF3D" : isT ? "#FF4D6A" : "#08070D"}" stroke-width="${isHero || isT ? 4 : 2}"/>`;
    const seen = (p.spottedBy ?? []).some((sid) => now.players.find((q) => q.steamId === sid)?.team !== p.team);
    if (seen) svg += `<circle cx="${c.x + r}" cy="${c.y - r}" r="5" fill="#FF4D6A"/>`;
    svg += `<text x="${c.x + r + 4}" y="${c.y + 5}" font-family="DejaVu Sans" font-size="${isHero ? 20 : 15}" fill="#F3F0FF" stroke="#08070D" stroke-width="3" paint-order="stroke">${esc(p.name.slice(0, 14))}${p.health < 100 ? ` ${p.health}` : ""}</text>`;
  }
  const head = `<rect x="0" y="0" width="${S}" height="44" fill="#08070D" fill-opacity="0.85"/><text x="14" y="29" font-family="DejaVu Sans" font-size="20" fill="#F3F0FF">${esc(title.slice(0, 95))}</text>`;
  const foot = `<rect x="0" y="${S - 34}" width="${S}" height="34" fill="#08070D" fill-opacity="0.85"/><text x="14" y="${S - 11}" font-family="DejaVu Sans" font-size="15" fill="#B8B0D8">${esc(`${match.map} · bohater ${hp?.name ?? hero} (${team}) · ślad 3 s · czerwona kropka = widziany przez wroga · X = śmierć w oknie`)}</text>`;
  const radar = join(process.cwd(), "public", cfg.radarImage.replace(/\.webp$/, ".png"));
  const full = await sharp(radar).resize(S, S).flatten({ background: "#08070D" }).png().toBuffer();
  const base = await sharp(full).modulate({ brightness: Number(opt("--bright", "1.35")) }).extract({ left: ox, top: oy, width: side, height: side }).resize(S, S, { kernel: "cubic" }).png().toBuffer();
  await sharp(base).composite([{ input: Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${S}" height="${S}">${svg}${head}${foot}</svg>`) }]).png().toFile(out);
  console.log(out);
  await prisma.$disconnect();
}
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
main().catch((e) => { console.error(e); process.exit(1); });
