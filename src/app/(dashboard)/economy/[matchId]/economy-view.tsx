"use client";

import { useRef, useState } from "react";
import { ChevronDown } from "lucide-react";
import { BuyCoordinationGrid } from "@/components/charts/buy-coordination-grid";
import { Panel } from "@/components/studio";
import { LazyDetails } from "@/components/ui";
import { useT } from "@/lib/i18n/client";
import type { Economy, EconomyRound, GearGroup, economyTotals } from "@/lib/match/economy";
import type { EconomyBreak } from "@/lib/match/economy-story";
import { EconomyChart, EconomyLegend } from "./economy-chart";
import { EconomyNumbers } from "./economy-numbers";
import { EconomyStory } from "./economy-story";
import { RoundPurchases } from "./round-purchases";

const DETAILS = "group border-b border-[var(--border)] px-3 last:border-b-0 sm:px-5";

/** The match economy: did gear decide and where the money went, every round on one axis, and who bought what in the chosen one. */
export function EconomyView({
  matchId,
  economy,
  breaks,
  totals,
  early,
  me,
  names,
}: {
  matchId: string;
  economy: Economy;
  breaks: EconomyBreak[];
  totals: ReturnType<typeof economyTotals>;
  early: boolean;
  me: string | null;
  /** The team in focus and the other one; by a player's name when the viewer isn't in the match. */
  names: [string, string];
}) {
  const t = useT();
  const { rounds } = economy;
  // The costliest break first; without one the first round with a purchase to look at.
  const longest = [...breaks].sort((a, b) => b.rounds.length - a.rounds.length)[0];
  const start = longest?.rounds[0] ?? (rounds.find((r) => r.advice) ?? rounds.find((r) => r.group) ?? rounds.find((r) => r.us) ?? rounds[0]).number;
  const [selected, setSelected] = useState(start);
  const [picked, setPicked] = useState<EconomyBreak | null>(longest ?? null);
  const [group, setGroup] = useState<GearGroup | null>(null);
  const [hover, setHover] = useState<((r: EconomyRound) => boolean) | null>(null);
  const purchases = useRef<HTMLDivElement>(null);

  const covers = (b: EconomyBreak) => b.rounds.includes(selected);
  const item = (picked && covers(picked) ? picked : null) ?? breaks.find((b) => b.rounds[0] === selected) ?? breaks.find(covers) ?? null;

  const pick = (round: number, from = item) => {
    setSelected(round);
    setPicked(from);
    // On a small screen the purchases may be out of sight.
    requestAnimationFrame(() => {
      const el = purchases.current;
      if (!el) return;
      const { top, bottom } = el.getBoundingClientRect();
      if (top <= window.innerHeight - 240 && bottom >= 160) return;
      const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      el.scrollIntoView({ block: "center", behavior: still ? "auto" : "smooth" });
    });
  };

  const missing = rounds.filter((r) => !r.us).map((r) => `R${r.number}`);
  const index = rounds.findIndex((r) => r.number === selected);
  const sync = (value: number | null) => (value == null ? "–" : `${Math.round(value)}%`);

  return (
    <>
      <EconomyStory
        economy={economy}
        breaks={breaks}
        early={early}
        missing={missing}
        group={group}
        onGroup={setGroup}
        selected={item}
        onBreak={(b) => pick(b.rounds[0], b)}
        onHover={(test) => setHover(() => test)}
      />

      <Panel
        id="ekonomia.rundy"
        title={t("raport.ekonomia.axis")}
        summary={`${rounds.filter((r) => r.won).length}/${rounds.length}`}
        actions={<EconomyLegend fix={breaks.length > 0} />}
      >
        <EconomyChart rounds={rounds} names={names} selected={selected} onSelect={pick} breaks={breaks} lit={hover ?? (group ? (r) => r.group === group : null)} />
      </Panel>

      <div ref={purchases}>
        <RoundPurchases
          matchId={matchId}
          round={rounds[index]}
          names={names}
          me={me}
          early={early}
          item={item}
          onPrev={index > 0 ? () => setSelected(rounds[index - 1].number) : undefined}
          onNext={index < rounds.length - 1 ? () => setSelected(rounds[index + 1].number) : undefined}
        />
      </div>

      <Section title={t("raport.ekonomia.grid")} result={<>{t("raport.ekonomia.syncShort")} <Figure>{sync(totals.syncUs)}</Figure> : <Figure>{sync(totals.syncThem)}</Figure></>}>
        <BuyCoordinationGrid rounds={rounds} names={names} me={me} sync={[totals.syncUs, totals.syncThem]} onSelect={pick} />
      </Section>
      <Section title={t("raport.ekonomia.numbers")} result={<>{t("raport.ekonomia.upsets")} <Figure>{totals.upsetsUs}:{totals.upsetsThem}</Figure></>}>
        <EconomyNumbers rounds={rounds} names={names} totals={totals} />
      </Section>
    </>
  );
}

function Figure({ children }: { children: React.ReactNode }) {
  return <span className="font-mono font-semibold tabular-nums text-[var(--text-primary)]">{children}</span>;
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
          <span className="ml-auto text-xs font-normal sm:text-[13px] normal-case tracking-normal text-[var(--text-secondary)] group-open:hidden">{result}</span>
        </summary>
      }
    >
      {children}
    </LazyDetails>
  );
}
