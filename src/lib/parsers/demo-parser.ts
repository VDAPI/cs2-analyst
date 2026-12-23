/**
 * Demo Parser Service
 *
 * Wraps @laihoe/demoparser2 (Rust-based) to extract structured data
 * from CS2 .dem files. Runs server-side only (Node.js bindings).
 */

import type {
  ParsedDemo,
  ParsedKill,
  ParsedPlayer,
  ParsedRound,
  ParsedRoundPlayer,
  ParsedBombEvent,
  ParsedGrenade,
  GrenadeType,
  DemoHeader,
} from "@/types";
import { detectClutchesBySide, type ClutchInputKill } from "@/lib/utils/clutches";
import { otherSide, ruleSideAtRound, sideInRound, type Side } from "@/lib/utils/sideSplit";
import { loadDemoParser, parseTickRows, type DemoParser } from "./load-parser";
import { matchEndTickFor } from "./replay-data";
import { linkThrows, type ThrownKind } from "./grenade-throws";
import { ranksFromTicks } from "./ranks";
import { computeKast, matchRating } from "./rating";
import { resolveRoster, type RosterInfo } from "./roster";
import { resolveRounds, roundForTick } from "./round-bounds";
import { readMatchSamples, type SampledRound } from "./round-samples";

/**
 * Weapons whose player_hurt damage counts as utility damage.
 *
 * A player_hurt event carries exactly one weapon string and is counted once, so
 * no event can be billed twice no matter how many aliases this set holds.
 * Fire damage arrives as `inferno` (checked on a real CS2 demo with
 * demoparser2 0.41.3: `npx tsx scripts/debug-parse.ts <file.dem>` dumps the
 * distinct `player_hurt.weapon` values).
 */
const UTILITY_WEAPONS = new Set(["hegrenade", "inferno", "molotov"]);
const FIRE_WEAPONS = new Set(["inferno", "molotov"]);

// demoparser2 (native bindings), or the E2E fixture parser.
const getParser = loadDemoParser;

// ─── Helper: safe field access ────────────────────────────

function num(val: unknown, fallback = 0): number {
  if (typeof val === "number") return val;
  if (typeof val === "string") return parseFloat(val) || fallback;
  return fallback;
}

function str(val: unknown, fallback = ""): string {
  if (typeof val === "string") return val;
  if (val != null) return String(val);
  return fallback;
}

function bool(val: unknown): boolean {
  if (val === true || val === "true") return true;
  if (typeof val === "number") return val > 0;
  return false;
}

/** round_end rows with the game's own round counter (restored rounds), without it if it can't be read. */
function roundEndRows(parser: DemoParser, filePath: string): Record<string, unknown>[] {
  try {
    return (parser.parseEvent(filePath, "round_end", [], ["total_rounds_played"]) ?? []) as Record<string, unknown>[];
  } catch {
    return (parser.parseEvent(filePath, "round_end") ?? []) as Record<string, unknown>[];
  }
}

/**
 * player_blind rows. Tournament servers don't record that event: there the
 * blinds are read from the players' flash duration just before and after
 * every flashbang (95% of the events' enemies on demos that have both).
 */
function blindRows(parser: DemoParser, filePath: string): Record<string, unknown>[] {
  const events = (parser.parseEvent(filePath, "player_blind") as Record<string, unknown>[] | null) ?? [];
  if (events.length > 0) return events;
  const flashes = (parser.parseEvent(filePath, "flashbang_detonate", ["X", "Y", "Z"]) as Record<string, unknown>[] | null) ?? [];
  if (flashes.length === 0) return [];
  try {
    const ticks = [...new Set(flashes.flatMap((f) => [num(f.tick) - 1, num(f.tick) + 1]))].sort((a, b) => a - b);
    return blindsFromTicks(flashes, parseTickRows(parser, filePath, ["flash_duration", "is_alive"], ticks));
  } catch (err) {
    console.warn("[demo-parser] blinds unavailable:", err);
    return [];
  }
}

// ─── Main parser ─────────────────────────────────────────

export async function parseDemoFile(rawPath: string): Promise<ParsedDemo> {
  const parser = await getParser();

  // demoparser2 (Rust) can fail with "IllegalPathOp" on Windows-style backslash
  // paths. Normalize to forward slashes before any parser call.
  const filePath = rawPath.replace(/\\/g, "/");
  console.log(`[parseDemoFile] rawPath="${rawPath}" normalized="${filePath}"`);

  // 1. Header
  const rawHeader = parser.parseHeader(filePath);
  const header: DemoHeader = {
    map: str(rawHeader?.map_name, "unknown"),
    // CS2 headers carry neither of these; both are derived from the rounds below.
    duration: num(rawHeader?.playback_time),
    tickRate: num(rawHeader?.tickrate, 64),
    totalTicks: num(rawHeader?.playback_ticks),
    date: new Date(),
    server: str(rawHeader?.server_name),
    scoreCT: 0,
    scoreT: 0,
  };

  // 2. Detect real match start (skip knife round in FACEIT demos)
  // begin_new_match fires twice in FACEIT: once at start, once after knife round.
  // The LAST occurrence marks the real match start.
  const beginMatchEvents = parser.parseEvent(filePath, "begin_new_match") as Record<string, unknown>[] | null;
  let matchStartTick = 0;
  if (beginMatchEvents && beginMatchEvents.length > 0) {
    const sorted = beginMatchEvents.sort((a, b) => num(a.tick) - num(b.tick));
    matchStartTick = num(sorted[sorted.length - 1].tick);
  }

  // 3. Rounds. demoparser2 0.41 returns winner/reason as numbers (2 = T,
  // 3 = CT; CS2 RoundEndReason) — see round-end.ts.
  const bounds = resolveRounds({
    roundEnds: roundEndRows(parser, filePath),
    roundStarts: (parser.parseEvent(filePath, "round_start") ?? []) as Record<string, unknown>[],
    freezeEnds: (parser.parseEvent(filePath, "round_freeze_end") ?? []) as Record<string, unknown>[],
    matchStartTick,
  });
  const rounds: ParsedRound[] = bounds.map((b) => ({
    number: b.number,
    winner: b.winner,
    winReason: b.winReason,
    startTick: b.startTick,
    endTick: b.endTick,
    ctScore: 0,
    tScore: 0,
    ctEquipValue: 0,
    tEquipValue: 0,
    ctMoney: 0,
    tMoney: 0,
    buyTypeCT: "UNKNOWN",
    buyTypeT: "UNKNOWN",
  }));

  // Events after the match is over (cs_win_panel_match — e.g. the "world"
  // suicides when players leave the server) must not count. Without a win
  // panel, allow a short grace after the last round_end for exit frags.
  const lastRoundEndTick = bounds.length ? bounds[bounds.length - 1].endTick : Infinity;
  let winPanelTicks: number[] = [];
  try {
    const winPanel = (parser.parseEvent(filePath, "cs_win_panel_match") as Record<string, unknown>[] | null) ?? [];
    winPanelTicks = winPanel.map((e) => num(e.tick));
  } catch {
    // optional event
  }
  // Shared with the replay data (shots/damage/reloads), see matchEndTickFor.
  const matchEndTick = matchEndTickFor(lastRoundEndTick, header.tickRate, winPanelTicks);
  /** Round of an event; null for warmup, knife and void rounds and after the match. */
  const roundAt = (tick: number) => roundForTick(tick, bounds, matchEndTick);

  // Per-player per-round economy snapshots
  // Key: `${roundNumber}|${steamId}` -> snapshot
  const roundPlayerEcon = new Map<
    string,
    { roundNumber: number; steamId: string; equipValue: number; money: number; buyType: string }
  >();
  // Per-player per-round damage totals (populated during damage loop below)
  // Key: `${roundNumber}|${steamId}` -> damage
  const damageByRoundPlayer = new Map<string, number>();

  // 4. Deaths. Nobody can die before the freeze time ends: those rows are the
  // server resetting players when it restores a round, or someone leaving.
  const freezeEndByRound = new Map(bounds.map((b) => [b.number, b.freezeEndTick]));
  const deaths = ((parser.parseEvent(filePath, "player_death", ["X", "Y", "Z"]) ?? []) as Record<string, unknown>[])
    .map((row) => ({ row, tick: num(row.tick), victimId: str(row.user_steamid), round: roundAt(num(row.tick)) }))
    .filter(
      (d): d is typeof d & { round: number } =>
        d.round !== null && d.victimId !== "" && d.tick >= (freezeEndByRound.get(d.round) ?? 0)
    );
  const damageEvents = (parser.parseEvent(filePath, "player_hurt") ?? []) as Record<string, unknown>[];

  // ── Live sides, economy, callouts, ranks and inventories from the ticks ──
  // `team_num` on a tick is the player's LIVE side (2 = T, 3 = CT) — unlike
  // parsePlayerInfo.team_number it needs no per-half flipping.
  const firstContact = new Map<number, number>();
  for (const e of [...deaths.map((d) => d.row), ...damageEvents]) {
    const attackerId = str(e.attacker_steamid);
    if (!attackerId || attackerId === str(e.user_steamid)) continue;
    const tick = num(e.tick);
    const round = roundAt(tick);
    if (round !== null && tick < (firstContact.get(round) ?? Infinity)) firstContact.set(round, tick);
  }
  const samples = readMatchSamples(
    parser,
    filePath,
    bounds.map((b): SampledRound => ({ ...b, firstContactTick: firstContact.get(b.number) ?? null })),
    deaths.map((d) => ({ tick: d.tick, steamId: d.victimId })),
    header.tickRate
  );
  const liveTeamsByRound = new Map([...samples.rounds].map(([n, s]) => [n, s.teams]));
  // Rounds whose economy is known (buy types set below).
  const economyRounds = new Set<number>();
  for (const round of rounds) {
    const economy = samples.rounds.get(round.number)?.economy;
    if (!economy) continue;
    economyRounds.add(round.number);
    round.ctEquipValue = economy.CT.equipValue;
    round.tEquipValue = economy.T.equipValue;
    round.ctMoney = economy.CT.money;
    round.tMoney = economy.T.money;
    round.buyTypeCT = classifyBuyType(economy.CT.equipValue, economy.CT.players);
    round.buyTypeT = classifyBuyType(economy.T.equipValue, economy.T.players);
    for (const [steamId, { equipValue, money }] of economy.players) {
      roundPlayerEcon.set(`${round.number}|${steamId}`, {
        roundNumber: round.number,
        steamId,
        equipValue,
        money,
        buyType: classifyBuyType(equipValue, 1),
      });
    }
  }

  // 5. Roster. A player's team is the side they FINISHED the match on: never
  // compare it to a round-level side without resolving the side for that round.
  const playerRoster = resolveRoster(
    (parser.parsePlayerInfo(filePath) ?? []) as RosterInfo[],
    samples.active,
    liveTeamsByRound
  );
  const sameTeam = (a: string, b: string) => {
    const ta = playerRoster.get(a)?.team;
    return ta !== undefined && ta === playerRoster.get(b)?.team;
  };
  for (const [key, econ] of roundPlayerEcon) if (!playerRoster.has(econ.steamId)) roundPlayerEcon.delete(key);

  // teamA = players who finished on CT, teamB = players who finished on T.
  // header.scoreCT / Round.ctScore hold teamA's score, scoreT / tScore teamB's.
  const teamASideByRound = resolveTeamASides({
    roundNumbers: rounds.map((r) => r.number),
    liveTeamsByRound,
    playerRoster,
  });
  const score = scoreRounds(rounds, teamASideByRound);

  // Pistol rounds follow the match format (MR12 → 1 and 13, wingman MR8 →
  // 1 and 9): the first round and the first side swap.
  const pistols = pistolRoundNumbers(teamASideByRound);
  for (const round of rounds) {
    if (!pistols.has(round.number) || !economyRounds.has(round.number)) continue;
    round.buyTypeCT = "PISTOL";
    round.buyTypeT = "PISTOL";
  }
  for (const econ of roundPlayerEcon.values()) {
    if (pistols.has(econ.roundNumber)) econ.buyType = "PISTOL";
  }
  header.scoreCT = score.teamA;
  header.scoreT = score.teamB;

  // CS2 demo headers carry no playback time/ticks — derive them from the rounds.
  if (bounds.length > 0) {
    if (!header.totalTicks) header.totalTicks = lastRoundEndTick;
    if (!header.duration) {
      header.duration = Math.max(
        0,
        Math.round((lastRoundEndTick - bounds[0].startTick) / header.tickRate)
      );
    }
  }

  const totalRounds = rounds.length || 1;

  // 6. Kill events
  const kills: ParsedKill[] = [];

  /** A kill that credits nobody: suicide / world death or a team kill. */
  const isNonEnemyKill = (k: Pick<ParsedKill, "attackerSteamId" | "victimSteamId">) =>
    k.attackerSteamId === k.victimSteamId || sameTeam(k.attackerSteamId, k.victimSteamId);

  for (const { row: k, tick, victimId, round: roundNum } of deaths) {
    // A death without an attacker (fall, bomb, world) is recorded like a
    // suicide: the victim's death counts, nobody gets the kill.
    const rawAttackerId = str(k.attacker_steamid);
    const attackerId = rawAttackerId || victimId;

    const kill: ParsedKill = {
      tick,
      roundNumber: roundNum,
      attackerSteamId: attackerId,
      attackerName: rawAttackerId ? str(k.attacker_name) : str(k.user_name),
      victimSteamId: victimId,
      victimName: str(k.user_name),
      assisterSteamId: k.assister_steamid ? str(k.assister_steamid) : undefined,
      weapon: str(k.weapon) || (rawAttackerId ? "" : "world"),
      headshot: bool(k.headshot),
      wallbang: bool(k.penetrated),
      throughSmoke: bool(k.thrusmoke),
      noScope: bool(k.noscope),
      flashAssisted: bool(k.assistedflash),
      // No attacker → no attacker position; use the victim's spot instead of
      // (0,0,0), which kill heatmaps would draw at the world origin.
      attackerPos: rawAttackerId
        ? { x: num(k.attacker_X), y: num(k.attacker_Y), z: num(k.attacker_Z) }
        : { x: num(k.user_X), y: num(k.user_Y), z: num(k.user_Z) },
      victimPos: {
        x: num(k.user_X),
        y: num(k.user_Y),
        z: num(k.user_Z),
      },
      isFirstKill: false,
      victimInventory: samples.inventoryAtDeath.get(`${tick}|${victimId}`) ?? null,
    };

    kills.push(kill);
  }

  // Mark first kills (opening duels only count enemy kills)
  markFirstKills(kills, isNonEnemyKill);

  // 7. Damage events (for ADR)
  // Track HP per player per round to correctly cap overkill damage. Every hurt
  // event updates the tracker (self, team and world damage too); only damage
  // to enemies is credited.
  const damageByPlayer = new Map<string, number>();
  const utilityDamageByPlayer = new Map<string, number>();
  /** Credited (capped, enemy-only) grenade damage, for per-grenade totals. */
  const grenadeHits: GrenadeHit[] = [];

  // Sort damage events by tick to correctly track HP drain within a round
  const sortedDamage = damageEvents
    .sort((a, b) => num(a.tick) - num(b.tick));

  // HP tracker: reset to 100 for each player at round start
  const playerHp = new Map<string, number>();
  let currentRoundForHp = 0;

  for (const d of sortedDamage) {
    const victimId = str(d.user_steamid);
    if (!victimId) continue;

    const tick = num(d.tick);
    const roundNum = roundAt(tick);
    if (roundNum === null) continue;

    // Reset HP tracker at new round
    if (roundNum !== currentRoundForHp) {
      currentRoundForHp = roundNum;
      playerHp.clear();
    }

    // Get victim's current HP (default 100 at round start)
    const victimHp = playerHp.get(victimId) ?? 100;
    const rawDmg = num(d.dmg_health);
    const actualDmg = Math.max(0, Math.min(rawDmg, victimHp));

    // Update victim's HP — the event's remaining health when present
    const remaining = typeof d.health === "number" ? d.health : victimHp - actualDmg;
    playerHp.set(victimId, Math.max(0, remaining));

    const attackerId = str(d.attacker_steamid);
    // World damage, self-damage and friendly fire are not credited
    if (!attackerId || attackerId === victimId) continue;
    if (sameTeam(attackerId, victimId)) continue;

    damageByPlayer.set(attackerId, (damageByPlayer.get(attackerId) ?? 0) + actualDmg);

    const weapon = str(d.weapon);
    if (UTILITY_WEAPONS.has(weapon)) {
      utilityDamageByPlayer.set(
        attackerId,
        (utilityDamageByPlayer.get(attackerId) ?? 0) + actualDmg
      );
      grenadeHits.push({
        attackerSteamId: attackerId,
        tick,
        kind: FIRE_WEAPONS.has(weapon) ? "MOLOTOV" : "HE",
        damage: actualDmg,
      });
    }

    const rpKey = `${roundNum}|${attackerId}`;
    damageByRoundPlayer.set(rpKey, (damageByRoundPlayer.get(rpKey) ?? 0) + actualDmg);
  }

  // 8. Bomb events
  // `site` is the bombsite trigger's entity index (e.g. 184), not a letter.
  // The planter's/defuser's place name ("BombsiteA") gives the letter per index.
  const bombFields = ["X", "Y", "Z", "last_place_name"];
  const bombPlanted = parser.parseEvent(filePath, "bomb_planted", bombFields) as Record<string, unknown>[];
  const bombDefused = parser.parseEvent(filePath, "bomb_defused", bombFields) as Record<string, unknown>[];
  const bombExploded = parser.parseEvent(filePath, "bomb_exploded", bombFields) as Record<string, unknown>[];

  const siteByEntity = new Map<string, "A" | "B">();
  for (const b of [...(bombPlanted ?? []), ...(bombDefused ?? [])]) {
    const letter = bombSiteLetter(b.site, b.user_last_place_name);
    if (letter && b.site != null) siteByEntity.set(str(b.site), letter);
  }

  const bombEvents: ParsedBombEvent[] = [];

  function parseBombEvents(events: Record<string, unknown>[] | null, type: string) {
    for (const b of events ?? []) {
      const tick = num(b.tick);
      const roundNumber = roundAt(tick);
      if (roundNumber === null) continue;
      const site =
        bombSiteLetter(b.site, type === "EXPLODED" ? undefined : b.user_last_place_name) ??
        (b.site != null ? siteByEntity.get(str(b.site)) : undefined) ??
        bombEvents.find((e) => e.roundNumber === roundNumber && e.site)?.site;
      bombEvents.push({
        tick,
        roundNumber,
        type,
        playerSteamId: str(b.user_steamid),
        pos: { x: num(b.user_X), y: num(b.user_Y), z: num(b.user_Z) },
        site,
      });
    }
  }

  parseBombEvents(bombPlanted, "PLANTED");
  parseBombEvents(bombDefused, "DEFUSED");
  parseBombEvents(bombExploded, "EXPLODED");

  // 9. Grenade events
  const grenades: ParsedGrenade[] = [];

  const grenadeEventMap: Array<{ event: string; type: GrenadeType }> = [
    { event: "smokegrenade_detonate", type: "SMOKE" },
    { event: "flashbang_detonate", type: "FLASH" },
    { event: "hegrenade_detonate", type: "HE" },
    { event: "inferno_startburn", type: "MOLOTOV" },
    { event: "decoy_detonate", type: "DECOY" },
  ];

  // Enemies blinded, for flash effectiveness. Grenade entity indices are
  // recycled during a match, so a blind belongs to the flash with the same
  // entityid that detonated on (about) the same tick.
  const blindByEntity = new Map<number, Array<{ tick: number; duration: number }>>();
  for (const b of blindRows(parser, filePath)) {
    const victimId = str(b.user_steamid);
    const attackerId = str(b.attacker_steamid);
    const duration = num(b.blind_duration);
    if (duration <= MIN_BLIND_S || !playerRoster.has(victimId) || !attackerId || sameTeam(attackerId, victimId)) continue;
    const entry = { tick: num(b.tick), duration };
    const eid = num(b.entityid);
    const arr = blindByEntity.get(eid);
    if (arr) arr.push(entry);
    else blindByEntity.set(eid, [entry]);
  }

  // End of every fire / smoke: the expire event with the same entityid.
  const expiryTicks = (event: string): Map<number, number[]> => {
    const byEntity = new Map<number, number[]>();
    try {
      for (const e of (parser.parseEvent(filePath, event) as Record<string, unknown>[] | null) ?? []) {
        const eid = num(e.entityid);
        const arr = byEntity.get(eid);
        if (arr) arr.push(num(e.tick));
        else byEntity.set(eid, [num(e.tick)]);
      }
      for (const arr of byEntity.values()) arr.sort((a, b) => a - b);
    } catch {
      // optional — the grenade just has no known end
    }
    return byEntity;
  };
  const infernoExpireByEntity = expiryTicks("inferno_expire");
  const smokeExpireByEntity = expiryTicks("smokegrenade_expired");
  /** ms from `tick` to the entity's expiry; undefined when unknown or not credible (index reused). */
  const lifeMs = (byEntity: Map<number, number[]>, eid: number, tick: number, maxS: number) => {
    const end = byEntity.get(eid)?.find((t) => t >= tick);
    if (end === undefined || end - tick > maxS * header.tickRate) return undefined;
    return Math.round(((end - tick) / header.tickRate) * 1000);
  };
  const grenadeWindows: GrenadeWindow[] = [];

  for (const { event, type } of grenadeEventMap) {
    const events = parser.parseEvent(filePath, event, ["X", "Y", "Z"]) as Record<string, unknown>[] | null;
    for (const e of events ?? []) {
      const tick = num(e.tick);
      const roundNumber = roundAt(tick);
      if (roundNumber === null) continue;

      const throwerSteamId = str(e.user_steamid);
      if (!throwerSteamId) continue;

      const entityId = num(e.entityid);

      // Flash: count enemies blinded from player_blind
      let playersFlashed = 0;
      let totalBlindDuration = 0;
      if (type === "FLASH") {
        const blinds = (blindByEntity.get(entityId) ?? []).filter(
          (b) => Math.abs(b.tick - tick) <= FLASH_BLIND_TICK_SLACK
        );
        playersFlashed = blinds.length;
        totalBlindDuration = blinds.reduce((sum, b) => sum + b.duration, 0);
      }

      if (type === "HE" || type === "MOLOTOV") {
        let endTick = tick + HE_DAMAGE_WINDOW_TICKS;
        if (type === "MOLOTOV") {
          const expire = infernoExpireByEntity.get(entityId)?.find((t) => t >= tick);
          // Capped at the max burn time: entity indices are recycled, so a
          // missing inferno_expire must not pull in a later fire's expire.
          const maxEnd = tick + Math.round(header.tickRate * MOLOTOV_FALLBACK_BURN_S);
          endTick = expire !== undefined ? Math.min(expire, maxEnd) : maxEnd;
        }
        grenadeWindows.push({ index: grenades.length, kind: type, throwerSteamId, startTick: tick, endTick });
      }

      grenades.push({
        tick,
        roundNumber,
        throwerSteamId,
        throwerName: str(e.user_name),
        type,
        // Replaced below by the real throw.
        throwTick: null,
        throwPos: { x: num(e.user_X), y: num(e.user_Y), z: num(e.user_Z) },
        landPos: { x: num(e.x), y: num(e.y), z: num(e.z) },
        trajectory: [],
        duration:
          type === "FLASH"
            ? Math.round(totalBlindDuration * 1000)
            : type === "SMOKE"
              ? lifeMs(smokeExpireByEntity, entityId, tick, SMOKE_MAX_LIFE_S)
              : type === "MOLOTOV"
                ? lifeMs(infernoExpireByEntity, entityId, tick, MOLOTOV_FALLBACK_BURN_S)
                : undefined,
        damageDealt: 0,
        playersFlashed,
      });
    }
  }

  // When and where each grenade left the hand: the weapon_fire behind it.
  const throwEvents = ((parser.parseEvent(filePath, "weapon_fire", ["X", "Y", "Z"]) ?? []) as Record<string, unknown>[])
    .filter((e) => roundAt(num(e.tick)) !== null)
    .map((e) => ({
      tick: num(e.tick),
      steamId: str(e.user_steamid),
      weapon: str(e.weapon),
      pos: { x: num(e.user_X), y: num(e.user_Y), z: num(e.user_Z) },
    }));
  const detonations = grenades.map((g) => ({
    tick: g.tick,
    throwerSteamId: g.throwerSteamId,
    type: g.type as ThrownKind,
    grenade: g,
  }));
  for (const [d, t] of linkThrows(throwEvents, detonations, header.tickRate)) {
    d.grenade.throwTick = t.tick;
    d.grenade.throwPos = t.pos;
  }

  // HE / molotov damage: the thrower's credited damage inside each grenade's window
  const grenadeDamage = assignGrenadeDamage(grenadeWindows, grenadeHits);
  for (const [index, dmg] of grenadeDamage) grenades[index].damageDealt = dmg;

  // Sort grenades by tick
  grenades.sort((a, b) => a.tick - b.tick);

  // 10. Aggregate player stats
  // Start from the roster, then enrich with kill data
  const playerStats = new Map<string, {
    steamId: string;
    name: string;
    team: "CT" | "T";
    kills: number;
    deaths: number;
    assists: number;
    flashAssists: number;
    hsKills: number;
    firstKills: number;
    firstDeaths: number;
  }>();

  // Initialize every player from the roster
  for (const [steamId, info] of playerRoster) {
    playerStats.set(steamId, {
      steamId,
      name: info.name,
      team: info.team,
      kills: 0,
      deaths: 0,
      assists: 0,
      flashAssists: 0,
      hsKills: 0,
      firstKills: 0,
      firstDeaths: 0,
    });
  }

  // Count kills and deaths from kill events. Suicides, world deaths and team
  // kills count as the victim's death but never as a kill.
  for (const k of kills) {
    const attacker = playerStats.get(k.attackerSteamId);
    const victim = playerStats.get(k.victimSteamId);

    if (attacker && !isNonEnemyKill(k)) {
      attacker.kills++;
      if (k.headshot) attacker.hsKills++;
      if (k.isFirstKill) attacker.firstKills++;
    }

    if (victim) {
      victim.deaths++;
      if (k.isFirstKill) victim.firstDeaths++;
    }
  }

  // Assists are tallied separately — see computeAssistCounts for why flash
  // assists are excluded from the regular assist total.
  for (const [steamId, counts] of computeAssistCounts(kills, playerRoster.keys())) {
    const p = playerStats.get(steamId);
    if (!p) continue;
    p.assists = counts.assists;
    p.flashAssists = counts.flashAssists;
  }

  // 11. Clutch detection (1vX)
  const clutchStatsByPlayer = computeClutchStats({
    rounds,
    kills,
    playerRoster,
    teamASideByRound,
  });

  const kast = computeKast(
    rounds.map((r) => r.number),
    kills,
    new Map([...playerRoster].map(([steamId, p]) => [steamId, p.team])),
    header.tickRate
  );

  // Build final player list
  const players: ParsedPlayer[] = Array.from(playerStats.values()).map((p) => {
    const totalDamage = damageByPlayer.get(p.steamId) ?? 0;
    const adr = totalDamage / totalRounds;
    const hsPercent = p.kills > 0 ? (p.hsKills / p.kills) * 100 : 0;

    const playerKast = kast.get(p.steamId) ?? 0;

    return {
      steamId: p.steamId,
      name: p.name,
      team: p.team,
      kills: p.kills,
      deaths: p.deaths,
      assists: p.assists,
      adr: Math.round(adr * 10) / 10,
      kast: Math.round(playerKast * 10) / 10,
      hltvRating: matchRating({
        kills: p.kills,
        deaths: p.deaths,
        assists: p.assists + p.flashAssists,
        adr,
        kast: playerKast,
        rounds: rounds.length,
      }),
      hsPercent: Math.round(hsPercent * 10) / 10,
      utilityDamage: Math.round(utilityDamageByPlayer.get(p.steamId) ?? 0),
      flashAssists: p.flashAssists,
      clutchWins: clutchStatsByPlayer.get(p.steamId)?.wins ?? 0,
      clutchAttempts: clutchStatsByPlayer.get(p.steamId)?.attempts ?? 0,
      firstKills: p.firstKills,
      firstDeaths: p.firstDeaths,
    };
  });

  // Build RoundPlayer rows: union of econ snapshots and damage totals.
  const roundPlayerKeys = new Set<string>([
    ...roundPlayerEcon.keys(),
    ...damageByRoundPlayer.keys(),
  ]);
  const roundPlayers: ParsedRoundPlayer[] = [];
  for (const key of roundPlayerKeys) {
    const sep = key.indexOf("|");
    const roundNumber = Number(key.slice(0, sep));
    const steamId = key.slice(sep + 1);
    const econ = roundPlayerEcon.get(key);
    roundPlayers.push({
      roundNumber,
      steamId,
      equipValue: econ?.equipValue ?? 0,
      money: econ?.money ?? 0,
      damage: damageByRoundPlayer.get(key) ?? 0,
      buyType: econ?.buyType ?? "UNKNOWN",
    });
  }

  return {
    header,
    rounds,
    players,
    kills,
    grenades,
    bombEvents,
    roundPlayers,
    placeSamples: samples.places,
    demoRanks: ranksFromTicks(samples.rankRows),
    ticks: [],
  };
}

// ─── Pure helpers (exported for the no-demo regression tests) ─────────

/** The game counts an enemy as flashed from this long (its own enemies_flashed_total). */
const MIN_BLIND_S = 1;
/** Blinds are matched to a flash detonating within this many ticks. */
const FLASH_BLIND_TICK_SLACK = 2;
/** HE damage lands on (or right after) the detonate tick. */
const HE_DAMAGE_WINDOW_TICKS = 8;
/** Max burn time; also used when a molotov has no inferno_expire (≈7 s in CS2). */
const MOLOTOV_FALLBACK_BURN_S = 7.5;
/** Smokes last ~22 s; a later expiry belongs to another smoke with the reused entity index. */
const SMOKE_MAX_LIFE_S = 25;

/** player_blind rows rebuilt from tick rows one tick before and after each flashbang. */
export function blindsFromTicks(
  flashes: Record<string, unknown>[],
  rows: Record<string, unknown>[]
): Record<string, unknown>[] {
  const byTick = new Map<number, Map<string, Record<string, unknown>>>();
  for (const r of rows) {
    const tick = num(r.tick);
    let players = byTick.get(tick);
    if (!players) byTick.set(tick, (players = new Map()));
    players.set(str(r.steamid), r);
  }
  return flashes.flatMap((f) => {
    const before = byTick.get(num(f.tick) - 1);
    return [...(byTick.get(num(f.tick) + 1) ?? [])]
      .filter(([id, r]) => bool(r.is_alive) && num(r.flash_duration) > 0 && num(r.flash_duration) !== num(before?.get(id)?.flash_duration))
      .map(([id, r]) => ({
        tick: f.tick,
        entityid: f.entityid,
        attacker_steamid: f.user_steamid,
        user_steamid: id,
        blind_duration: r.flash_duration,
      }));
  });
}

export interface GrenadeHit {
  attackerSteamId: string;
  tick: number;
  kind: "HE" | "MOLOTOV";
  /** Credited damage (HP-capped, enemies only). */
  damage: number;
}

export interface GrenadeWindow {
  /** Caller's index of the grenade. */
  index: number;
  kind: "HE" | "MOLOTOV";
  throwerSteamId: string;
  /** Detonate / inferno_startburn tick. */
  startTick: number;
  /** Last tick its damage can land on (inferno_expire for a molotov). */
  endTick: number;
}

/**
 * Damage per grenade: each hit goes to the thrower's grenade of the same kind
 * whose window covers the hit tick (the latest-started one if several do), so
 * a molotov collects its whole burn and no hit is counted twice.
 */
export function assignGrenadeDamage(
  windows: GrenadeWindow[],
  hits: GrenadeHit[]
): Map<number, number> {
  const byThrower = new Map<string, GrenadeWindow[]>();
  for (const w of windows) {
    const key = `${w.throwerSteamId}|${w.kind}`;
    const arr = byThrower.get(key);
    if (arr) arr.push(w);
    else byThrower.set(key, [w]);
  }
  for (const arr of byThrower.values()) arr.sort((a, b) => a.startTick - b.startTick);

  const out = new Map<number, number>();
  for (const w of windows) out.set(w.index, 0);
  for (const h of hits) {
    const arr = byThrower.get(`${h.attackerSteamId}|${h.kind}`);
    if (!arr) continue;
    let match: GrenadeWindow | undefined;
    for (const w of arr) {
      if (w.startTick > h.tick) break;
      if (h.tick <= w.endTick) match = w;
    }
    if (match) out.set(match.index, (out.get(match.index) ?? 0) + h.damage);
  }
  return out;
}

/**
 * Flag the opening kill of every round: the earliest enemy kill (no suicides,
 * world deaths or team kills). Exactly one per round, so a collateral (two
 * victims on one tick) gives the killer one opening kill and one victim one
 * opening death, not two of each.
 */
export function markFirstKills<K extends Pick<ParsedKill, "tick" | "roundNumber" | "isFirstKill">>(
  kills: K[],
  isNonEnemyKill: (k: K) => boolean
): void {
  const firstByRound = new Map<number, K>();
  for (const k of kills) {
    k.isFirstKill = false;
    if (isNonEnemyKill(k)) continue;
    const existing = firstByRound.get(k.roundNumber);
    if (!existing || k.tick < existing.tick) firstByRound.set(k.roundNumber, k);
  }
  for (const k of firstByRound.values()) k.isFirstKill = true;
}

/**
 * Bombsite letter from a bomb event's `site` (a letter on some sources, the
 * trigger's entity index on CS2) or the player's place name ("BombsiteA").
 */
export function bombSiteLetter(site: unknown, placeName: unknown): "A" | "B" | undefined {
  if (site === "A" || site === "B") return site;
  if (typeof placeName === "string") {
    const m = /bombsite\s*_?([AB])\b/i.exec(placeName);
    if (m) return m[1].toUpperCase() as "A" | "B";
  }
  return undefined;
}

export interface TeamASidesInput {
  roundNumbers: number[];
  /** Round → steamId → live team_num (2 = T, 3 = CT) sampled in that round. */
  liveTeamsByRound: Map<number, Map<string, number>>;
  /** steamId → side at END of match (teamA = finished on CT). */
  playerRoster: Map<string, { team: Side }>;
}

/**
 * teamA's (finished-on-CT team's) side in every round, by majority of the live
 * team_num samples. Rounds without samples use the MR12/MR3 rule counted back
 * from the last round, which also covers matches that end before halftime.
 */
export function resolveTeamASides({
  roundNumbers,
  liveTeamsByRound,
  playerRoster,
}: TeamASidesInput): Map<number, Side> {
  const lastRound = roundNumbers.reduce((m, n) => Math.max(m, n), 0);
  const out = new Map<number, Side>();
  for (const n of roundNumbers) {
    let ct = 0;
    let t = 0;
    for (const [steamId, teamNum] of liveTeamsByRound.get(n) ?? []) {
      const finalSide = playerRoster.get(steamId)?.team;
      if (!finalSide || (teamNum !== 2 && teamNum !== 3)) continue;
      const live: Side = teamNum === 3 ? "CT" : "T";
      // A teamB player on side X means teamA is on the other side.
      const teamASide = finalSide === "CT" ? live : otherSide(live);
      if (teamASide === "CT") ct++;
      else t++;
    }
    out.set(n, ct === t ? ruleSideAtRound("CT", n, lastRound) : ct > t ? "CT" : "T");
  }
  return out;
}

/**
 * Credit every round to the team that played the winning side and fill the
 * cumulative ctScore (teamA) / tScore (teamB).
 */
export function scoreRounds(
  rounds: Pick<ParsedRound, "number" | "winner" | "ctScore" | "tScore">[],
  teamASideByRound: Map<number, Side>
): { teamA: number; teamB: number } {
  const lastRound = rounds.reduce((m, r) => Math.max(m, r.number), 0);
  let teamA = 0;
  let teamB = 0;
  for (const r of [...rounds].sort((a, b) => a.number - b.number)) {
    const teamASide = teamASideByRound.get(r.number) ?? ruleSideAtRound("CT", r.number, lastRound);
    if (r.winner === teamASide) teamA++;
    else teamB++;
    r.ctScore = teamA;
    r.tScore = teamB;
  }
  return { teamA, teamB };
}

export interface AssistCounts {
  assists: number;
  flashAssists: number;
}

/**
 * Tally assists per player, keyed by steamId.
 *
 * DESIGN DECISION — deliberate divergence from HLTV. `assists` and `flashAssists`
 * are disjoint: a kill whose assist came from a flashbang increments `flashAssists`
 * only, never both counters. HLTV folds flash assists into the regular assist
 * total; we keep them apart so a utility contribution is not also billed as
 * fragging support, and so the two columns can be read independently.
 *
 * Do NOT "align this with HLTV" by incrementing both — the split is the point.
 * Anything comparing our assist totals against HLTV's must add the columns back
 * together at the call site.
 */
export function computeAssistCounts(
  kills: Pick<ParsedKill, "assisterSteamId" | "flashAssisted">[],
  knownSteamIds: Iterable<string>
): Map<string, AssistCounts> {
  const counts = new Map<string, AssistCounts>();
  for (const steamId of knownSteamIds) {
    counts.set(steamId, { assists: 0, flashAssists: 0 });
  }

  for (const k of kills) {
    if (!k.assisterSteamId) continue;
    const c = counts.get(k.assisterSteamId);
    if (!c) continue;
    if (k.flashAssisted) c.flashAssists++;
    else c.assists++;
  }

  return counts;
}

export interface ClutchWinsInput {
  rounds: Pick<ParsedRound, "number" | "winner">[];
  kills: Pick<ParsedKill, "tick" | "roundNumber" | "attackerSteamId" | "victimSteamId">[];
  /** steamId → side at END of match (as reported by parsePlayerInfo). */
  playerRoster: Map<string, { team: "CT" | "T" }>;
  /**
   * Side of teamA (the players who finished on CT) in each round — from
   * `resolveTeamASides`. Rounds missing here use the MR12/MR3 rule.
   */
  teamASideByRound: Map<number, Side>;
}

export interface ClutchTally {
  wins: number;
  attempts: number;
}

/**
 * Count 1vX clutches (attempts and wins) per player.
 *
 * A round's `winner` is an absolute side, but `playerRoster` holds end-of-match
 * sides. Every round is therefore resolved against the side map that was
 * actually in play (per round, so overtime and short matches work) — using the
 * roster verbatim would invert the won/lost flag on every round played on the
 * other side.
 */
export function computeClutchStats({
  rounds,
  kills,
  playerRoster,
  teamASideByRound,
}: ClutchWinsInput): Map<string, ClutchTally> {
  const killsByRound = new Map<number, ClutchInputKill[]>();
  for (const k of kills) {
    const entry: ClutchInputKill = {
      tick: k.tick,
      attackerSteamId: k.attackerSteamId,
      victimSteamId: k.victimSteamId,
    };
    const list = killsByRound.get(k.roundNumber);
    if (list) list.push(entry);
    else killsByRound.set(k.roundNumber, [entry]);
  }

  const finalTeamBySteamId = new Map<string, Side>();
  for (const [steamId, info] of playerRoster) finalTeamBySteamId.set(steamId, info.team);
  const lastRound = rounds.reduce((m, r) => Math.max(m, r.number), 0);

  const clutches = detectClutchesBySide({
    rounds: rounds.map((r) => ({
      id: String(r.number),
      number: r.number,
      winner: r.winner,
      kills: killsByRound.get(r.number) ?? [],
    })),
    finalTeamBySteamId,
    sideAt: (finalSide, roundNumber) =>
      sideInRound(finalSide, roundNumber, teamASideByRound, lastRound),
  });

  const out = new Map<string, ClutchTally>();
  for (const c of clutches) {
    const tally = out.get(c.clutcherSteamId) ?? { wins: 0, attempts: 0 };
    tally.attempts++;
    if (c.won) tally.wins++;
    out.set(c.clutcherSteamId, tally);
  }
  return out;
}

/** Won 1vX clutches per player (see computeClutchStats). */
export function computeClutchWins(input: ClutchWinsInput): Map<string, number> {
  const wins = new Map<string, number>();
  for (const [steamId, tally] of computeClutchStats(input)) {
    if (tally.wins > 0) wins.set(steamId, tally.wins);
  }
  return wins;
}

/**
 * Pistol rounds of a match: round 1 and the first round after the first side
 * swap (the regulation halftime — 13 in MR12, 9 in wingman MR8). Overtime
 * halves start with full money, so later swaps are not pistol rounds. The
 * sides come from `resolveTeamASides`, which falls back to the MR12 rule for
 * rounds without live samples (→ 13).
 */
export function pistolRoundNumbers(teamASideByRound: Map<number, Side>): Set<number> {
  const numbers = [...teamASideByRound.keys()].sort((a, b) => a - b);
  const out = new Set<number>();
  if (numbers.length === 0) return out;
  out.add(numbers[0]);
  for (let i = 1; i < numbers.length; i++) {
    const n = numbers[i];
    if (n !== numbers[i - 1] + 1) continue;
    if (teamASideByRound.get(n) !== teamASideByRound.get(numbers[i - 1])) {
      out.add(n);
      break;
    }
  }
  return out;
}

/**
 * Classify buy type based on total team equipment value (pistol rounds are
 * set afterwards from the match format, see `pistolRoundNumbers`).
 * SKILL.md thresholds:
 * - Eco: avg equip < $1000 per player
 * - Half buy: avg equip $1000-$2500
 * - Force buy: avg equip $2500-$4000
 * - Full buy: avg equip >= $4000
 */
function classifyBuyType(totalEquip: number, playerCount: number): string {
  if (playerCount === 0) return "UNKNOWN";

  const avgEquip = totalEquip / playerCount;
  if (avgEquip < 1000) return "ECO";
  if (avgEquip < 2500) return "HALF_BUY";
  if (avgEquip < 4000) return "FORCE_BUY";
  return "FULL_BUY";
}

/**
 * Quick parse — only extract scoreboard data (fast, no tick data).
 */
export async function parseScoreboard(
  filePath: string
): Promise<ParsedPlayer[]> {
  const result = await parseDemoFile(filePath);
  return result.players;
}
