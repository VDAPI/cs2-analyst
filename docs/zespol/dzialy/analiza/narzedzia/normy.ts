/**
 * Środek (p25/p50/p75) każdej metryki raportu na prawdziwych demach z lokalnej bazy: dema HLTV obok pozostałych.
 * Przelicza i zapisuje próbki norm (NormSample), więc tylko na bazie testowej.
 *   DATABASE_URL=... npx tsx docs/zespol/dzialy/analiza/narzedzia/normy.ts
 */
import { PrismaClient } from "@prisma/client";
import { isHiddenMetric } from "../../../../../src/lib/findings/hidden";
import { computeAndPersistNormSamples } from "../../../../../src/lib/norms/persist";
import { METRIC_DIRECTION, percentile, sampleKey, type SampleMetrics } from "../../../../../src/lib/norms/norms";

async function main() {
  const prisma = new PrismaClient();
  const matches = await prisma.match.findMany({ select: { id: true, upload: { select: { fileName: true } } } });
  for (const m of matches) await computeAndPersistNormSamples(prisma, m.id);
  const hltv = new Set(matches.filter((m) => /hltv/i.test(m.upload?.fileName ?? "")).map((m) => m.id));
  const samples = await prisma.normSample.findMany({ where: { side: "all" }, select: { matchId: true, metrics: true } });

  const middle = (key: string, pro: boolean) => {
    const values = samples
      .filter((s) => hltv.has(s.matchId) === pro)
      .flatMap((s) => (s.metrics as SampleMetrics)[key]?.[0] ?? [])
      .sort((a, b) => a - b);
    if (values.length === 0) return "–";
    return `${[0.25, 0.5, 0.75].map((q) => Math.round(percentile(values, q) * 10) / 10).join(" / ")} (${values.length})`;
  };
  const rows = Object.keys(METRIC_DIRECTION).filter((k) => !isHiddenMetric(k)).map((k) => [k, sampleKey(k)]);
  for (const k of ["moving_first", "first_bullet"]) rows.push([`${k} (karabiny)`, sampleKey(k, "rifle")]);
  console.log("metryka".padEnd(26), "pro (HLTV)".padEnd(30), "pozostałe");
  for (const [name, key] of rows) console.log(name.padEnd(26), middle(key, true).padEnd(30), middle(key, false));
  await prisma.$disconnect();
}

void main();
