/* eslint-disable */
// @ts-nocheck
/** Prawda z .dem: dla każdego weapon_fire flaga ziemi, luneta i niecelność liczona przez grę (fire_bullets). Zapis: /tmp/str/<match>.json */
import * as p from "@laihoe/demoparser2"; import { writeFileSync } from "node:fs"; import { PrismaClient } from "@prisma/client";
const h: any = p;
const FILES: Record<string, string> = { esea: "esea-de_dust2-2c5bdd12", faceit: "faceit-de_mirage-6de46e85", valve: "valve-de_mirage-472514809", "pro:de_inferno": "hltv-de_inferno-2395492", "pro:de_mirage": "hltv-de_mirage-2394170", "pro:de_nuke": "hltv-de_nuke-221001" };
(async () => {
  const db = new PrismaClient();
  const ms: any[] = await db.$queryRaw`select id,map,src from mm`;
  for (const m of ms) {
    const f = `/home/user/demos/${FILES[m.src] ?? FILES[`${m.src}:${m.map}`]}.dem`;
    const fires = h.parseEvent(f, "weapon_fire", ["is_airborne", "is_scoped", "m_fAccuracyPenalty", "Z", "velocity_X", "velocity_Y", "velocity_Z", "ping", "duck_amount"]) as any[];
    const bul = h.parseEvent(f, "fire_bullets") as any[];
    const key = (s: string, t: number) => `${s}:${t}`;
    const B = new Map<string, any>(); for (const b of bul) B.set(key(b.user_steamid, b.tick), b);
    const shots = new Map<string, number>(); const db_: any[] = await db.$queryRaw`select s.tick,s."steamId" from "ShotEvent" s join "Round" r on r.id=s."roundId" where r."matchId"=${m.id}`;
    for (const s of db_) shots.set(key(s.steamId, s.tick), 1);
    let j = 0, d = 0, g = 0; const out: any[] = [];
    for (const e of fires) { const k = key(e.user_steamid, e.tick); let b = null, off = null; for (const o of [0, 1, -1, 2, -2]) { const x = B.get(key(e.user_steamid, e.tick + o)); if (x) { b = x; off = o; break; } }
      if (b) j++; if (shots.has(k)) d++; if (/knife|bayonet|grenade|flashbang|molotov|decoy|c4|taser/.test(e.weapon)) g++;
      out.push({ s: e.user_steamid, t: e.tick, w: e.weapon, air: e.user_is_airborne, sc: e.user_is_scoped, pen: e.user_m_fAccuracyPenalty, duck: e.user_duck_amount, inacc: b?.inaccuracy ?? null, spread: b?.spread ?? null, off }); }
    console.log(m.src, m.map, "fires", fires.length, "nonguns", g, "bullets", bul.length, "joined", j, "in DB", d, "dbshots", db_.length, "off0", out.filter(x => x.off === 0).length, "airNull", out.filter(x=>x.air==null).length);
    writeFileSync(`/tmp/str/${m.id}.json`, JSON.stringify(out));
  }
  await db.$disconnect();
})();
