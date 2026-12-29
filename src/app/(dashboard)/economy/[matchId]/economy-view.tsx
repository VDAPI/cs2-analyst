"use client";

import { useRef, useState } from "react";
import { ChevronDown } from "lucide-react";
import { BuyCoordinationGrid } from "@/components/charts/buy-coordination-grid";
import { Panel, usePanel } from "@/components/studio";
import { useLocale, useT } from "@/lib/i18n/client";
import type { Economy, EconomyRound, economyTotals } from "@/lib/match/economy";
import { beatFull, bestSteal, breakCost, isMistake, type EconomyBreak } from "@/lib/match/economy-story";
import { cn } from "@/lib/utils/cn";
import { EconomyChart, EconomyLegend } from "./economy-chart";
import { EconomyNumbers } from "./economy-numbers";
import { EconomyStory, groupTest, type RoundGroup } from "./economy-story";
import { shortMoney } from "./money";
import { RoundPurchases } from "./round-purchases";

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
  /** The team in focus and the other one: us and rivals, or lineups by name when the viewer isn't in the match. */
  names: [string, string];
}) {
  const t = useT();
  const locale = useLocale();
  const { rounds } = economy;
  // The costliest break first; without one the best buy, then the first round with a purchase to look at.
  const costliest = [...breaks].sort((a, b) => breakCost(b) - breakCost(a))[0];
  const best = bestSteal(rounds, early);
  // The buy that paid off keeps the mistakes company, unless they fill the list by themselves.
  const steal = breaks.length < 3 ? best : null;
  const start = costliest?.rounds[0] ?? best?.round ?? (rounds.find((r) => r.advice) ?? rounds.find((r) => r.group) ?? rounds.find((r) => r.us) ?? rounds[0]).number;
  // Kept when the other team is picked: the same round from their side.
  const [selected, setSelected] = useState(start);
  const [group, setGroup] = useState<RoundGroup | null>(null);
  const [hover, setHover] = useState<((r: EconomyRound) => boolean) | null>(null);
  const purchases = useRef<HTMLDivElement>(null);

  // A break that starts in this round comes before a habit that only passes through it.
  const item = breaks.find((b) => b.rounds[0] === selected) ?? breaks.find((b) => b.rounds.includes(selected)) ?? null;

  const pick = (round: number) => {
    setSelected(round);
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

  const gear =
    totals.upsetsUs + totals.upsetsThem > 0 ? (
      <>{t("raport.ekonomia.upsets")} <Figure>{totals.upsetsUs}:{totals.upsetsThem}</Figure></>
    ) : (
      <>{t("raport.ekonomia.avgBoth")} CT <Figure>{shortMoney(totals.ct, locale)}</Figure> : T <Figure>{shortMoney(totals.t, locale)}</Figure></>
    );

  return (
    <>
      <EconomyStory
        economy={economy}
        breaks={breaks}
        early={early}
        missing={missing}
        group={group}
        onGroup={setGroup}
        steal={steal}
        selected={item}
        round={selected}
        onRound={pick}
        onHover={(test) => setHover(() => test)}
      />

      <Panel
        id="ekonomia.rundy"
        title={t("raport.ekonomia.axis")}
        summary={`${rounds.filter((r) => r.won).length}/${rounds.length}`}
        actions={<EconomyLegend fix={rounds.some((r) => r.advice) || breaks.some(isMistake)} weighty={breaks.some((b) => !isMistake(b))} steal={rounds.some(beatFull)} />}
      >
        <EconomyChart rounds={rounds} names={names} selected={selected} onSelect={pick} breaks={breaks} lit={hover ?? (group ? groupTest(group) : null)} />
      </Panel>

      <div ref={purchases}>
        <RoundPurchases
          key={names[0]}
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

      <Section id="ekonomia.gracze.otwarte" title={t("raport.ekonomia.grid")} result={<>{t("raport.ekonomia.syncShort")} <Figure>{sync(totals.syncUs)}</Figure> : <Figure>{sync(totals.syncThem)}</Figure></>}>
        <BuyCoordinationGrid rounds={rounds} names={names} me={me} sync={[totals.syncUs, totals.syncThem]} onSelect={pick} />
      </Section>
      <Section id="ekonomia.liczby.otwarte" title={t("raport.ekonomia.numbers")} result={gear}>
        <EconomyNumbers rounds={rounds} names={names} totals={totals} />
      </Section>
    </>
  );
}

function Figure({ children }: { children: React.ReactNode }) {
  return <span className="font-mono font-semibold tabular-nums text-[var(--text-primary)]">{children}</span>;
}

/**
 * A detail table, shut until asked for; it looks like the panels above and shows
 * its result while shut. The panel cookie lists what the viewer changed from
 * "open", so here an id on the list means opened: the state is remembered too.
 */
function Section({ id, title, result, children }: { id: string; title: string; result: React.ReactNode; children: React.ReactNode }) {
  const { open: untouched, toggle } = usePanel(id);
  const open = !untouched;
  const body = id.replaceAll(".", "-");
  return (
    <section aria-label={title} className="border-b border-[var(--border)] px-3 last:border-b-0 sm:px-5">
      <h2 className="font-display text-sm font-semibold uppercase tracking-[0.08em]">
        <button
          type="button"
          onClick={toggle}
          aria-expanded={open}
          aria-controls={body}
          className="flex min-h-12 w-full flex-wrap items-center gap-x-2 rounded-md text-left uppercase tracking-[inherit] text-[var(--text-primary)] focus-visible:shadow-[inset_0_0_0_2px_var(--accent)] focus-visible:outline-none lg:min-h-11"
        >
          <ChevronDown className={cn("h-4 w-4 shrink-0 text-[var(--text-secondary)] transition-transform duration-150", !open && "-rotate-90")} aria-hidden />
          {title}
          {!open && <span className="ml-auto font-sans text-xs font-normal normal-case tracking-normal text-[var(--text-secondary)] sm:text-[13px]">{result}</span>}
        </button>
      </h2>
      <div id={body} hidden={!open}>{open && children}</div>
    </section>
  );
}
