/* eslint-disable */
// @ts-nocheck
/**
 * Dział Analiza, narzędzie (nie kod aplikacji): czy detektory są lepsze niż przed zmianą?
 * Liczy zgłoszenia prawdziwych meczów bieżącym kodem i porównuje je z werdyktami z audytu (werdykty.json).
 * Opis użycia: README.md obok.
 *
 * Uruchamia własny potok aplikacji (computeAndPersistFindings) na podstawionym kliencie Prisma, który zapisy trzyma
 * w pamięci. Dzięki temu nowe parametry analiz i nowe pola wejść działają bez zmian tutaj. Sesja z bazą jest tylko do odczytu.
 */
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";

const argv = process.argv.slice(2);
const opt = (k: string): string | undefined => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : undefined; };
const HERE = __dirname;
const SRC = resolve(opt("--src") ?? join(HERE, "../../../../.."));
const ROUNDS_PER_MATCH = 24;
/** Dopasowanie: ± tyle sekund od ocenionego momentu. */
const MATCH_S = 2;
/** Typy tej samej serii strzałów: po zmianie reguły ten sam błąd może dostać inną nazwę. */
const FAMILY: Record<string, string> = { moving_shot: "strzał w ruchu", late_strafe: "strzał w ruchu", air_shot: "strzał w ruchu" };
const family = (t: string) => FAMILY[t] ?? t;
const VERDICTS = ["prawdziwy", "watpliwy", "falszywy"] as const;
const log = (...a: unknown[]) => console.error(...a);

/** Alias "@/..." musi wskazywać oceniany katalog, więc startujemy ponownie z jego tsconfig. */
function restart(): never {
  const req = createRequire(join(SRC, "package.json"));
  const url = opt("--db") ?? process.env.DATABASE_URL;
  if (!url) { log("Podaj --db <url> albo DATABASE_URL."); process.exit(2); }
  const ro = new URL(url);
  ro.searchParams.set("options", "-c default_transaction_read_only=on");
  const r = spawnSync(process.execPath, [req.resolve("tsx/cli"), "--tsconfig", join(SRC, "tsconfig.json"), __filename, ...argv], {
    stdio: "inherit",
    env: { ...process.env, OCENA_CHILD: "1", DATABASE_URL: ro.toString().replace(/options=[^&]*/, "options=-c%20default_transaction_read_only%3Don") },
  });
  process.exit(r.status ?? 1);
}

/** Klient Prisma do odczytu; zapisy trafiają do pamięci, a modele *Stats i Finding czyta się już tylko z niej. */
function memoryPrisma(db: any, mapOf: Map<string, string>) {
  const mem = new Map<string, any[]>();
  const rows = (m: string) => mem.get(m) ?? mem.set(m, []).get(m)!;
  const inMemory = (m: string) => m === "finding" || /Stats$/.test(m);
  const hit = (w: any = {}) => (r: any) =>
    (typeof w.matchId !== "string" || r.matchId === w.matchId) && (typeof w.steamId !== "string" || r.steamId === w.steamId) &&
    (!w.match?.map || mapOf.get(r.matchId) === w.match.map);
  const model = (name: string) => new Proxy(db[name], {
    get(t, op: string) {
      if (op === "createMany") return async ({ data }: any) => { rows(name).push(...[data].flat()); return { count: [data].flat().length }; };
      if (op === "deleteMany") return async ({ where }: any = {}) => { mem.set(name, rows(name).filter((r) => !hit(where)(r))); return { count: 0 }; };
      if (/^(create|update|upsert|delete)/.test(op)) return async () => ({});
      if (inMemory(name) && op === "findMany") return async ({ where }: any = {}) => rows(name).filter(hit(where));
      if (inMemory(name) && op === "count") return async ({ where }: any = {}) => rows(name).filter(hit(where)).length;
      const v = t[op];
      return typeof v === "function" ? v.bind(t) : v;
    },
  });
  const proxy: any = new Proxy(db, {
    get(t, k: string) {
      if (k === "$transaction") return async (x: any) => (typeof x === "function" ? x(proxy) : Promise.all(x));
      if (k === "$executeRaw" || k === "$executeRawUnsafe") return async () => 0;
      const v = t[k];
      if (typeof k === "string" && v && typeof v === "object" && "findMany" in v) return model(k);
      return typeof v === "function" ? v.bind(t) : v;
    },
  });
  return { proxy, rows };
}

/** Typy ukryte przed graczem (src/lib/findings/hidden.ts, jeśli istnieje): każdy eksport Set lub tablica nazw typów. */
function hiddenTypes(load: (p: string) => any, types: string[]): Set<string> {
  if (!existsSync(join(SRC, "src/lib/findings/hidden.ts"))) return new Set();
  const lists = [load("src/lib/findings/hidden.ts").HIDDEN_FINDING_TYPES].filter((v: any) => v instanceof Set || Array.isArray(v)) as any[];
  const out = new Set(lists.flatMap((l) => [...l]).filter((t) => types.includes(t)));
  if (out.size === 0) log("Uwaga: hidden.ts nie eksportuje listy typów, liczę wszystko jako widoczne.");
  return out;
}

const demoKey = (file: string) => file.replace(/^.*\//, "").replace(/\.dem.*$/, "");

/** Mecz z werdyktów dla meczu z bazy: po nazwie dema, a gdy inna, po mapie i co najmniej 8 wspólnych graczach. */
function verdictMatch(m: any, verdicts: any[]): string | null {
  if (verdicts.some((v) => v.match === m.key)) return m.key;
  for (const key of new Set(verdicts.filter((v) => v.map === m.map).map((v) => v.match))) {
    const seen = new Set(verdicts.filter((v) => v.match === key).flatMap((v) => [v.steamId, v.target]).filter(Boolean));
    if (m.players.filter((id: string) => seen.has(id)).length >= 8) return key as string;
  }
  return null;
}

/**
 * Każde zgłoszenie dostaje najwyżej jeden werdykt, najbliższy w czasie (najpierw ten sam typ). Gdy detektor zwija serię do
 * jednego zgłoszenia, jej powtórki znikają. Rundy nie porównujemy: tick jest ten sam po ponownym wczytaniu dema, a numer
 * rundy może się przesunąć (runda cofnięta).
 */
function matchVerdicts(verdicts: any[], findings: any[]) {
  const by = new Map<string, any[]>();
  for (const f of findings) { const k = `${f.match}|${f.steamId}|${family(f.type)}`; (by.get(k) ?? by.set(k, []).get(k)!).push(f); }
  const pairs = verdicts.flatMap((v) => (by.get(`${v.match}|${v.steamId}|${family(v.type)}`) ?? [])
    .map((f) => ({ v, f, d: Math.abs(f.tick - v.tick) / f.tickRate }))
    .filter((p) => p.d <= MATCH_S));
  const score = (p: any) => (p.f.type === p.v.type ? 0 : 100) + p.d + (p.v.target && p.f.target !== p.v.target ? 0.001 : 0);
  pairs.sort((a, b) => score(a) - score(b));
  const taken = new Map<any, any>(); const used = new Set<any>();
  for (const { v, f } of pairs) if (!taken.has(v) && !used.has(f)) { taken.set(v, f); used.add(f); }
  const near = new Set(pairs.map((p) => p.f));
  return { taken, near };
}

async function main() {
  const t0 = Date.now();
  const req = createRequire(join(SRC, "package.json"));
  const load = (p: string) => require(join(SRC, p));
  const { PrismaClient } = req("@prisma/client");
  const db = new PrismaClient();
  const { computeAndPersistFindings, FINDINGS_STAMP } = load("src/lib/findings/persist.ts");
  const { computeAndPersistUtility } = load("src/lib/analysis/persist-utility.ts");
  const { withDecodeCache } = load("src/lib/replay/decode-cache.ts");
  const { FINDING_TYPES } = load("src/lib/findings/catalog.ts");
  const types = Object.keys(FINDING_TYPES);
  const hidden = hiddenTypes(load, types);

  const uploads = await db.demoUpload.findMany({
    where: { matchId: { not: null } }, orderBy: { createdAt: "desc" },
    select: { fileName: true, pro: true, match: { select: { id: true, map: true, tickRate: true, players: { select: { steamId: true } }, rounds: { select: { _count: { select: { players: true } } } } } } },
  });
  const all = JSON.parse(readFileSync(join(HERE, "werdykty.json"), "utf8"));
  const matches: any[] = [];
  for (const u of uploads) {
    const key = demoKey(u.fileName);
    const m: any = { id: u.match.id, key, map: u.match.map, tickRate: u.match.tickRate, players: u.match.players.map((p: any) => p.steamId), playerRounds: u.match.rounds.reduce((s: number, r: any) => s + r._count.players, 0) };
    m.key = verdictMatch(m, all) ?? key;
    if (matches.some((o) => o.key === m.key)) { log(`Pomijam starszą kopię dema ${key}.`); continue; }
    m.src = all.find((v: any) => v.match === m.key)?.src ?? (u.pro || key.startsWith("hltv") ? "pro" : key.split("-")[0]);
    matches.push(m);
  }
  if (matches.length === 0) throw new Error("W bazie nie ma przeanalizowanych meczów.");

  const { proxy, rows } = memoryPrisma(db, new Map(matches.map((m) => [m.id, m.map])));
  // Utility wszystkich meczów najpierw: baza lineupów powstaje z rzutów z całej mapy.
  for (const m of matches) await withDecodeCache(() => computeAndPersistUtility(proxy, m.id));
  for (const m of matches) await withDecodeCache(() => computeAndPersistFindings(proxy, m.id));
  await db.$disconnect();
  const byId = new Map(matches.map((m) => [m.id, m]));
  const findings = rows("finding").map((f) => { const m = byId.get(f.matchId); return { match: m.key, matchId: m.id, map: m.map, src: m.src, steamId: f.steamId, type: f.type, round: f.roundNumber, tick: f.tick, roundTime: f.roundTime, target: f.targetSteamId, detail: f.detail, tickRate: m.tickRate }; });

  const verdicts = all.filter((v: any) => matches.some((m) => m.key === v.match));
  if (verdicts.length < all.length) log(`Uwaga: ${all.length - verdicts.length} werdyktów dotyczy meczów, których nie ma w bazie; pomijam je.`);

  if (opt("--sample")) return sample(findings, matchVerdicts(verdicts, findings).near, hidden, Number(opt("--sample")), Number(opt("--seed") ?? 1));

  const pr = { pro: 0, pub: 0 };
  for (const m of matches) pr[m.src === "pro" ? "pro" : "pub"] += m.playerRounds;
  const rate = (l: any[], g: "pro" | "pub") => (pr[g] ? +((l.filter((f) => (f.src === "pro") === (g === "pro")).length / pr[g]) * ROUNDS_PER_MATCH).toFixed(2) : null);
  const audit = verdicts.filter((v: any) => v.set === "audyt"), control = verdicts.filter((v: any) => v.set === "kontrolna"), blind = verdicts.filter((v: any) => v.set?.startsWith("slepa"));
  const visible = findings.filter((f) => !hidden.has(f.type));
  const { taken } = matchVerdicts(audit, findings), seen = matchVerdicts(audit, visible).taken, seenControl = matchVerdicts(control, visible).taken, seenBlind = matchVerdicts(blind, visible).taken;
  /** [ile zostaje, ile oceniono] na każdy werdykt. */
  const survive = (l: any[], map: Map<any, any>) => Object.fromEntries(VERDICTS.map((k) => {
    const a = l.filter((v) => v.verdict === k);
    return [k, [a.filter((v) => map.has(v)).length, a.length]];
  }));
  const row = (typ: string, f: any[], v: any[], map = taken) => ({ typ, n: f.length, pro: rate(f, "pro"), pub: rate(f, "pub"), ...survive(v, map) });
  const git = (...a: string[]) => spawnSync("git", ["-C", SRC, ...a], { encoding: "utf8" }).stdout?.trim();
  const result = {
    kod: `${git("rev-parse", "--short", "HEAD") || "?"}${git("status", "--porcelain", "--", "src") ? " + zmiany" : ""}`, wersje: FINDINGS_STAMP, graczoRundy: pr, mecze: matches.map((m) => ({ match: m.key, src: m.src, zgloszen: findings.filter((f) => f.match === m.key).length })),
    typy: types.map((t) => ({ ...row(t, findings.filter((f) => f.type === t), audit.filter((v: any) => v.type === t)), ukryty: hidden.has(t) })),
    razem: row("RAZEM", findings, audit),
    widoczne: hidden.size ? row("WIDOCZNE DLA GRACZA", visible, audit, seen) : null,
    kontrolna: survive(control, seenControl),
    slepa: survive(blind, seenBlind),
    slepaTypy: Object.fromEntries([...new Set(blind.map((v: any) => v.type))].map((t) => [t, survive(blind.filter((v: any) => v.type === t), seenBlind)])),
    zgodneOceny: survive(audit.filter((v: any) => v.second?.verdict === v.verdict), seen),
  };
  print(result, opt("--przed") ? JSON.parse(readFileSync(resolve(opt("--przed")!), "utf8")) : null);
  if (argv.includes("--lista")) for (const v of audit) {
    const lives = seen.has(v);
    if ((v.verdict === "prawdziwy" && !lives) || (v.verdict === "falszywy" && lives)) console.log(`${lives ? "ZOSTAJE" : "ZNIKA  "} ${v.verdict.padEnd(9)} ${v.type} ${v.match} r${v.round} t${v.tick} ${v.steamId} ${v.reason ?? ""}`);
  }
  if (opt("--out")) { writeFileSync(resolve(opt("--out")!), JSON.stringify(result, null, 1) + "\n"); log(`Zapisano ${opt("--out")}`); }
  log(`${((Date.now() - t0) / 1000).toFixed(0)} s, kod: ${SRC}`);
}

function print(r: any, before: any) {
  const s = (v: any) => (v == null ? "–" : v.toFixed(2)), of = (x: number[]) => (x[1] ? `${x[0]}/${x[1]}` : "–");
  const line = (x: any, b: any) => {
    const c = (v: string, o: any) => (b && o !== v ? `${o} → ${v}` : v);
    return [x.typ + (x.ukryty ? " (ukryty)" : ""), c(s(x.pro), s(b?.pro)), c(s(x.pub), s(b?.pub)), ...VERDICTS.map((k) => c(of(x[k]), b && of(b[k])))];
  };
  const old = (t: string) => before?.typy.find((x: any) => x.typ === t);
  const body = r.typy.filter((x: any) => x.n || x.prawdziwy[1] + x.watpliwy[1] + x.falszywy[1] || old(x.typ)?.n).map((x: any) => line(x, old(x.typ)));
  const sums = [line(r.razem, before?.razem)];
  if (r.widoczne) sums.push(line(r.widoczne, before && (before.widoczne ?? before.razem)));
  const head = ["typ", "pro/24", "publ./24", "prawdziwe", "wątpliwe", "fałszywe"];
  const w = head.map((_, i) => Math.max(...[head, ...body, ...sums].map((l) => l[i].length)));
  const out = (l: string[]) => console.log(l.map((c, i) => (i ? c.padStart(w[i]) : c.padEnd(w[i]))).join("  "));
  const bar = () => console.log("-".repeat(w.reduce((a, b) => a + b + 2, -2)));
  out(head); bar(); body.forEach(out); bar(); sums.forEach(out);
  const tail = (n: string, x: any) => console.log(`${n}: prawdziwe ${of(x.prawdziwy)}, wątpliwe ${of(x.watpliwy)}, fałszywe ${of(x.falszywy)}`);
  tail("\nPróba kontrolna (wybrana spośród zostających w wariantach z audytu)", r.kontrolna);
  tail("Ślepe próby (oceniający nie znali reguł)", r.slepa);
  for (const [t, x] of Object.entries(r.slepaTypy)) tail(`  ${t}`, x);
  tail("Tylko oceny zgodne u dwóch oceniających", r.zgodneOceny);
}

/** N nieocenionych zgłoszeń: po równo na typ, w typie po równo pro i publiczne, w stałej kolejności losowania. */
function sample(findings: any[], judged: Set<any>, hidden: Set<string>, n: number, seed: number) {
  let s = seed >>> 0;
  const rnd = () => { s = (s + 0x6d2b79f5) >>> 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const shuffle = (a: any[]) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const key = (f: any) => `${f.match}|${String(f.tick).padStart(8, "0")}|${f.steamId}|${f.target}`;
  const pool = findings.filter((f) => !judged.has(f) && !hidden.has(f.type)).sort((a, b) => (key(a) < key(b) ? -1 : 1));
  const queues = [...new Set(pool.map((f) => f.type))].sort().map((type) => {
    const [pro, pub] = [true, false].map((p) => shuffle(pool.filter((f) => f.type === type && (f.src === "pro") === p)));
    const q: any[] = []; while (pro.length || pub.length) { if (pub.length) q.push(pub.pop()); if (pro.length) q.push(pro.pop()); }
    return { type, zostalo: q.length, q };
  });
  const picked: any[] = [];
  while (picked.length < n && queues.some((x) => x.q.length)) for (const x of queues) if (picked.length < n && x.q.length) picked.push(x.q.shift());
  const typy = Object.fromEntries(queues.map((x) => [x.type, { wylosowane: picked.filter((f) => f.type === x.type).length, nieocenione: x.zostalo }]));
  const json = JSON.stringify({ seed, typy, zgloszenia: picked.sort((a, b) => (a.type + key(a) < b.type + key(b) ? -1 : 1)).map(({ tickRate, ...f }) => f) }, null, 1) + "\n";
  if (opt("--out")) { writeFileSync(resolve(opt("--out")!), json); log(`Zapisano ${opt("--out")}`); } else process.stdout.write(json);
}

if (process.env.OCENA_CHILD) main().catch((e) => { log(e); process.exit(1); });
else restart();
