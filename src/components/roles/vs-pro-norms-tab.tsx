import { cookies } from "next/headers";
import { ChevronDown } from "lucide-react";
import { InfoPopover } from "@/components/ui";
import { Panel, PanelGroup, PanelStateProvider } from "@/components/studio";
import { prisma } from "@/lib/db/prisma";
import type { MessageKey } from "@/lib/i18n/translate";
import { MIN_ROLE_VERDICT_N, MIN_VERDICT_N, WEAPON_METRICS, type Situation } from "@/lib/norms/norms";
import { normsRefreshedAt } from "@/lib/norms/persist";
import { formatNormValue, METRIC_GROUPS, SITUATION_KEY } from "@/lib/norms/view";
import { poolProfiles } from "@/lib/roles/persist";
import { formatProfileValue, PROFILE_FIELDS } from "@/lib/roles/view";
import { medianProfile, MIN_VS_MATCHES, normsPanels, profileNorms, vsRow } from "@/lib/roles/vs-pro";
import { PANELS_COOKIE, parsePanels } from "@/lib/studio/panels";
import { formatDateTime } from "@/lib/utils/formatters";
import { matchProfiles, playerTooFew, themTone, type VsContext } from "./vs-pro-context";
import { shortMetricLabel } from "./vs-pro-labels";
import { NormHead, NormRows, VERDICT_TONE, type NormColumns, type NormLine } from "./vs-pro-norms";

const WEAPONS: Situation[] = ["rifle", "awp", "smg", "pistol"];

/** Categories too small for a section of their own. */
const INTO: Record<string, string> = { economy: "teamplay", positioning: "teamplay" };

interface Section {
  key: string;
  title: string;
  lines: NormLine[];
  /** The shooting metrics per weapon class, folded under their section. */
  weapons?: Array<{ key: string; title: string; lines: NormLine[] }>;
}

/** Every norm, one panel per category under one line of column names; the first two are open. */
export async function VsProNormsTab({
  c,
  poolLabel,
}: {
  c: VsContext;
  /** "3 dema, 30 występów". */
  poolLabel: string;
}) {
  const { t, map, side, vs, player } = c;
  const [ref, other, refreshedAt, cookieStore] = await Promise.all([
    poolProfiles(prisma, { pool: c.refPool, side, map }),
    poolProfiles(prisma, { pool: c.otherPool, side, map }),
    normsRefreshedAt(prisma),
    cookies(),
  ]);

  const withPlayer = player != null && !playerTooFew(c);
  const youEnough = c.yourMatches >= MIN_VS_MATCHES;
  const known = (m: { value: number; matches: number } | undefined) => (m && m.matches >= MIN_VS_MATCHES ? m.value : null);

  const lineFor = (metric: string, situation: Situation, label: string): NormLine | null => {
    const norm = c.norm(metric, situation);
    const row = vsRow({ metric, situation }, c.you, norm);
    if (!row) return null;
    const otherNorm = c.otherNorm(metric, situation);
    const [you, them] = [known(c.you[row.key]), withPlayer ? known(player.medians[row.key]) : null];
    if (you == null && !norm && !otherNorm && them == null) return null;
    return {
      key: row.key,
      label,
      you: formatNormValue(you, row.unit),
      verdict: c.thin ? null : row.verdict,
      player: formatNormValue(them, row.unit),
      median: formatNormValue(norm?.p50 ?? null, row.unit),
      range: norm ? [norm.p25, norm.p75].map((v) => bare(formatNormValue(norm.p75 >= 10 ? Math.round(v) : v, row.unit))).join("–") : "",
      wide: norm != null && (norm.pool !== c.refPool || norm.map !== map),
      other: formatNormValue(otherNorm?.p50 ?? null, row.unit),
      n: norm?.n ?? null,
      pro: (vs === "rank" ? otherNorm : norm) != null,
    };
  };
  /** Rows without a pro number go last. */
  const real = (lines: Array<NormLine | null>) => {
    const known = lines.filter((l): l is NormLine => l != null);
    return [...known.filter((l) => l.pro), ...known.filter((l) => !l.pro)];
  };

  const sections = new Map<string, Section>();
  for (const g of METRIC_GROUPS) {
    const key = INTO[g.category] ?? g.category;
    const section = sections.get(key) ?? { key, title: t(`norms.category.${key}` as MessageKey), lines: [] };
    section.lines.push(...real(g.metrics.map((m) => lineFor(m, "all", shortMetricLabel(t, m)))));
    sections.set(key, section);
  }
  const shooting = sections.get("shooting");
  if (shooting) {
    shooting.weapons = WEAPON_METRICS.map((metric) => ({
      key: metric,
      title: shortMetricLabel(t, metric),
      lines: real(WEAPONS.map((s) => lineFor(metric, s, t(SITUATION_KEY[s])))),
    })).filter((b) => b.lines.length > 0);
  }

  const refStats = profileNorms(ref?.profiles ?? []);
  const otherStats = profileNorms(other?.profiles ?? []);
  const you = medianProfile(matchProfiles(c.yourSides));
  const theirs = withPlayer ? medianProfile(matchProfiles(player.sides)) : null;
  sections.set("timing", {
    key: "timing",
    title: t("vsPro.norms.timing"),
    lines: real(PROFILE_FIELDS.filter((f) => side === "all" || f.sides.includes(side)).map((f): NormLine => {
      const s = refStats[f.key];
      const show = (v: number | null | undefined) => formatProfileValue(v ?? null, f.unit);
      return {
        key: f.key,
        label: t(`roles.profile.${f.key}` as MessageKey),
        you: show(you[f.key]),
        verdict: null, // neither early nor late is better by itself
        player: show(theirs?.[f.key]),
        median: show(s?.p50),
        range: s ? `${bare(show(s.p25))}–${bare(show(s.p75))}` : "",
        wide: s != null && ref?.map !== map,
        other: show(otherStats[f.key]?.p50),
        n: s?.n ?? null,
        pro: (vs === "rank" ? otherStats[f.key] : s) != null,
      };
    })),
  });

  const columns: NormColumns = {
    metric: t("norms.colMetric"),
    you: youEnough ? t("vsPro.you") : undefined,
    player: withPlayer ? player.name : undefined,
    median: vs === "rank" ? c.rankName : t("vsPro.pro"),
    range: t("vsPro.diffs.band"),
    other: vs === "rank" ? t("vsPro.pro") : c.rankName,
    sample: t(vs === "rank" ? "vsPro.norms.sampleRank" : "vsPro.norms.sample"),
    proIs: vs === "rank" ? "other" : "median",
  };
  const list = [...sections.values()].filter((s) => s.lines.length > 0);
  if (list.length === 0) return <p className="px-3 py-6 text-sm text-[var(--text-secondary)] sm:px-5">{t("vsPro.diffs.noNorm")}</p>;

  const panels = list.map((s) => `vspro.norms-${s.key}`);
  const info = (
    <InfoPopover label={t("vsPro.norms.how")}>
      <div className="space-y-2">
        <p>{t("vsPro.norms.info", { n: MIN_VERDICT_N, role: MIN_ROLE_VERDICT_N })}</p>
        <p>{t("vsPro.norms.pool", { pool: poolLabel })}</p>
        <p>{refreshedAt ? t("norms.admin.lastRefresh", { date: formatDateTime(refreshedAt) }) : t("norms.admin.neverRefreshed")}</p>
      </div>
    </InfoPopover>
  );
  return (
    // Its own open state: the shared one has no way to say "shut until the viewer opens it".
    <PanelStateProvider initialShut={normsPanels(parsePanels(cookieStore.get(PANELS_COOKIE)?.value), panels)}>
      <NormHead columns={columns} info={info} />
      <PanelGroup panels={panels}>
        {list.map((s, i) => (
          <Panel key={s.key} id={panels[i]} title={s.title} className="grow-0" summary={<ShutSection lines={s.lines} c={c} />}>
            <NormRows lines={s.lines} columns={columns} label={s.title} />
            {s.weapons && s.weapons.length > 0 && (
              <details className="group/weapons border-t border-[var(--border)]">
                <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 px-3 text-[13px] font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)] focus-visible:shadow-[inset_0_0_0_2px_var(--accent)] focus-visible:outline-none sm:px-5 lg:min-h-9 [&::-webkit-details-marker]:hidden">
                  <ChevronDown className="h-4 w-4 shrink-0 -rotate-90 transition-transform duration-150 group-open/weapons:rotate-0" aria-hidden />
                  {t("vsPro.norms.weapons")}
                  <span className="ml-auto flex gap-3 font-mono text-[13px] group-open/weapons:hidden">
                    <Tallies lines={s.weapons.flatMap((b) => b.lines)} c={c} />
                  </span>
                </summary>
                {s.weapons.map((b) => (
                  <NormRows key={b.key} title={b.title} lines={b.lines} columns={columns} label={b.title} />
                ))}
              </details>
            )}
          </Panel>
        ))}
      </PanelGroup>
    </PanelStateProvider>
  );
}

/** How many values are outside the middle half, once there is a verdict at all. */
function Tallies({ lines, c }: { lines: NormLine[]; c: VsContext }) {
  return (["worse", "better"] as const).map((verdict) => {
    const n = lines.filter((l) => l.verdict === verdict).length;
    if (n === 0) return null;
    return (
      <span key={verdict} className="whitespace-nowrap">
        <span className={VERDICT_TONE[verdict]}>{n}</span>
        <span className="font-sans font-normal text-[var(--text-secondary)]"> {c.t(`vsPro.${verdict}`)}</span>
      </span>
    );
  });
}

/** What a shut section says: its verdicts, or without them its first metric: yours and the comparison's. A phone has no room for the metric's name, and numbers without one say nothing. */
function ShutSection({ lines, c }: { lines: NormLine[]; c: VsContext }) {
  if (lines.some((l) => l.verdict === "worse" || l.verdict === "better")) return <Tallies lines={lines} c={c} />;
  const first = lines.find((l) => l.you !== "–" && l.median !== "–") ?? lines[0];
  return (
    <>
      <span className="truncate font-sans text-[13px] font-normal text-[var(--text-secondary)] max-sm:hidden">{first.label}</span>
      {first.you !== "–" && <span className="max-sm:hidden whitespace-nowrap [word-spacing:-0.35em]">{first.you}</span>}
      {first.median !== "–" && <span className={`max-sm:hidden whitespace-nowrap [word-spacing:-0.35em] ${themTone(c)}`}>{first.median}</span>}
    </>
  );
}

/** "42%" → "42": a range repeats the unit of the value next to it. */
const bare = (text: string) => text.replace(/[^\d.,-]+$/u, "");
