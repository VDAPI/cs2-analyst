"use client";

import { useState } from "react";
import { ChevronDown } from "lucide-react";
import { BuyCoordinationGrid } from "@/components/charts/buy-coordination-grid";
import { Panel } from "@/components/studio";
import { InfoPopover, LazyDetails } from "@/components/ui";
import { useT } from "@/lib/i18n/client";
import { cn } from "@/lib/utils/cn";
import type { Economy, GearGroup, economyTotals } from "@/lib/match/economy";
import { EconomyChart } from "./economy-chart";
import { EconomyNumbers } from "./economy-numbers";
import { RoundPurchases } from "./round-purchases";

const GROUPS: GearGroup[] = ["cheaper", "similar", "pricier"];
const DETAILS = "group border-b border-[var(--border)] px-3 last:border-b-0 sm:px-5";

/** The match economy: did gear decide, the round axis, and who bought what in the chosen round. */
export function EconomyView({
  matchId,
  economy,
  totals,
  early,
  me,
  names,
  own,
}: {
  matchId: string;
  economy: Economy;
  totals: ReturnType<typeof economyTotals>;
  early: boolean;
  me: string | null;
  /** The team in focus and the other one; by a player's name when the viewer isn't in the match. */
  names: [string, string];
  own: boolean;
}) {
  const t = useT();
  const { rounds, groups, verdict } = economy;
  const advised = rounds.filter((r) => r.advice);
  const [selected, setSelected] = useState((advised[0] ?? rounds.find((r) => r.us) ?? rounds[0]).number);
  const [group, setGroup] = useState<GearGroup | null>(null);
  // The chart scrolls to a round picked elsewhere; `seq` repeats a scroll to the same round.
  const [target, setTarget] = useState<{ round: number; seq: number } | null>({ round: selected, seq: 0 });
  const scrollTo = (round: number) => setTarget((p) => ({ round, seq: (p?.seq ?? 0) + 1 }));
  const pick = (round: number) => {
    setSelected(round);
    scrollTo(round);
  };

  const missing = rounds.filter((r) => !r.us).map((r) => `R${r.number}`);
  const index = rounds.findIndex((r) => r.number === selected);

  return (
    <>
      <div className="grid grid-cols-3 gap-y-2 border-b border-[var(--border)] p-1 sm:px-2 md:grid-cols-[1.2fr_1fr_1fr_1fr] md:items-center">
        <div className="px-2 pt-1 max-md:col-span-3 md:px-3 md:pt-0">
          <div className="flex items-center gap-2 text-sm font-semibold text-[var(--text-secondary)]">
            {t(own ? "raport.ekonomia.questionUs" : "raport.ekonomia.questionThem")}
            <InfoPopover label={t("raport.wspolne.info")}>
              {t("raport.ekonomia.verdictInfo")}
              {early && <> {t("raport.ekonomia.earlyInfo")}</>}
              {missing.length > 0 && <> {t("raport.ekonomia.missingInfo", { rounds: missing.join(", ") })}</>}
            </InfoPopover>
          </div>
          <p
            className={cn(
              "font-display leading-tight",
              verdict === "unknown" ? "text-sm font-semibold text-[var(--text-secondary)]" : "text-lg font-bold text-[var(--text-primary)]"
            )}
          >
            {t(`raport.ekonomia.verdict.${verdict}`)}
          </p>
        </div>
        {GROUPS.map((g) => {
          const { won, total } = groups[g];
          const label = t(`raport.ekonomia.${g}`);
          return (
            <button
              key={g}
              type="button"
              disabled={total === 0}
              aria-pressed={group === g}
              aria-label={t("raport.ekonomia.groupShow", { label, won, total })}
              onClick={() => {
                setGroup(group === g ? null : g);
                if (group !== g) scrollTo(rounds.find((r) => r.group === g)!.number);
              }}
              className="flex min-h-14 flex-col items-start justify-center gap-x-3 rounded-lg border border-transparent px-2 py-1 text-left transition-colors duration-150 enabled:hover:bg-[var(--surface-2)] focus-visible:outline-none focus-visible:shadow-[0_0_0_3px_var(--accent-glow)] disabled:opacity-60 aria-pressed:border-[var(--border-active)] aria-pressed:bg-[var(--accent-muted)] md:flex-row md:items-center md:justify-start md:px-3"
            >
              <span className="font-mono text-[28px] font-bold leading-none tabular-nums text-[var(--text-primary)] md:text-[34px]">
                {total === 0 ? "0" : `${won}/${total}`}
              </span>
              <span className="text-[13px] font-semibold leading-tight text-[var(--text-primary)] max-md:mt-1 md:text-sm">
                {label}
                <span className="block text-[13px] font-normal text-[var(--text-secondary)]">
                  {total === 0 ? " " : t("raport.ekonomia.wins")}
                </span>
              </span>
            </button>
          );
        })}
      </div>

      <Panel id="ekonomia.rundy" title={t("raport.ekonomia.axis")} summary={`${rounds.filter((r) => r.won).length}/${rounds.length}`}>
        <EconomyChart rounds={rounds} names={names} selected={selected} onSelect={setSelected} group={group} target={target} />
      </Panel>

      <RoundPurchases
        matchId={matchId}
        round={rounds[index]}
        names={names}
        me={me}
        early={early}
        advised={advised}
        onPick={pick}
        onPrev={index > 0 ? () => pick(rounds[index - 1].number) : undefined}
        onNext={index < rounds.length - 1 ? () => pick(rounds[index + 1].number) : undefined}
      />

      <Section title={t("raport.ekonomia.grid")} result={<>{t("raport.ekonomia.syncShort")} {totals.syncUs == null ? "–" : `${Math.round(totals.syncUs)}%`}</>}>
        <BuyCoordinationGrid rounds={rounds} names={names} me={me} sync={[totals.syncUs, totals.syncThem]} onSelect={pick} />
      </Section>
      <Section title={t("raport.ekonomia.numbers")} result={<>{t("raport.ekonomia.upsets")} {totals.upsetsUs}:{totals.upsetsThem}</>}>
        <EconomyNumbers rounds={rounds} names={names} totals={totals} />
      </Section>
    </>
  );
}

/** A detail table, shut until asked for (and rendered only then); it looks like the panels above and shows its result while shut. */
function Section({ title, result, children }: { title: string; result: React.ReactNode; children: React.ReactNode }) {
  return (
    <LazyDetails
      className={DETAILS}
      summary={
        <summary className="flex min-h-12 cursor-pointer list-none flex-wrap items-center gap-x-2 font-display text-sm font-semibold uppercase tracking-[0.08em] text-[var(--text-primary)] focus-visible:shadow-[inset_0_0_0_2px_var(--accent)] focus-visible:outline-none lg:min-h-11 [&::-webkit-details-marker]:hidden">
          <ChevronDown className="h-4 w-4 shrink-0 -rotate-90 text-[var(--text-secondary)] transition-transform group-open:rotate-0" aria-hidden />
          {title}
          <span className="ml-auto text-[13px] font-normal normal-case tracking-normal text-[var(--text-secondary)] group-open:hidden">{result}</span>
        </summary>
      }
    >
      {children}
    </LazyDetails>
  );
}
