import { ArrowRight } from "lucide-react";
import { ReplayLink } from "@/components/studio";
import { SIDE_VAR } from "@/components/studio/tones";
import { PlayMap, type PlayMapLine, type PlayMapPlayer } from "@/components/team/play-map";
import type { MessageKey, TFunction } from "@/lib/i18n/translate";
import type { AntiStratReport, RoundBreakdown } from "@/lib/team/antistrat";
import { EARLY_S, typicalSetup, watchAnswer, type Watch } from "@/lib/team/prep";
import { ctSpotOf, shortPlace } from "@/lib/team/map-lanes";
import { Fold, FoldBody, FoldCover, MapToggle } from "./fold";
import { AddToPlan } from "./plan";
import type { SheetContext } from "./prep-grid";

export interface WatchView {
  value: string;
  unit: string;
  title: string;
  effect: string | null;
  /** Only when their own rounds confirm it. */
  answer: string | null;
}

const UNIT: Record<Watch["kind"], MessageKey> = {
  awp: "teamRival.unitCtFull",
  alone: "teamRival.unitCtFull",
  push: "teamRival.unitCt",
  retake: "teamRival.unitRetakes",
  postPlant: "teamRival.unitPlants",
};

/** One thing to watch in words, shared by the screen and the printed page. */
export function watchView(t: TFunction, lanes: string, names: AntiStratReport["names"], w: Watch): WatchView {
  const site = w.params.site ?? "";
  const place = w.params.place ?? "";
  const a = watchAnswer(lanes, w);
  const answer = !a
    ? null
    : a.key === "smoke" || a.key === "pair"
      ? t(`teamRival.answer.${a.key}`, { place: a.place })
      : a.key === "fastSite"
        ? a.via
          ? t("teamRival.answer.fastSiteVia", { site: a.site, via: a.via })
          : t("teamRival.answer.fastSite", { site: a.site })
        : a.key === "goSite"
          ? t("teamRival.answer.goSite", { site: a.site })
          : t(`teamRival.answer.${a.key}`);
  return {
    value: `${w.n}/${w.of}`,
    unit: t(UNIT[w.kind]),
    title: t(`teamRival.watch.${w.kind}`, { name: names[w.params.steamId ?? ""] ?? "", place, site }),
    effect: w.effect && t(`teamRival.effect.${w.effect.kind}`, { n: w.effect.n, of: w.effect.of, site: w.effect.site ?? "" }),
    answer,
  };
}

/** Duels worth drawing: more only turns into a hedgehog. */
const MAX_DUELS = 9;

interface Picture {
  /** The round the replay opens at. */
  round: RoundBreakdown;
  players: PlayMapPlayer[];
  lines: PlayMapLine[];
  bomb: readonly [number, number] | null;
}

/**
 * What proves the statement on the map: the whole setup for a lone defender,
 * their kills from the very spot for an AWP or a push, the fight after the
 * plant of one lost round for the rest.
 */
function watchPicture({ lanes, names }: SheetContext, w: Watch): Picture {
  const standing = (r: RoundBreakdown, ids?: string) =>
    r.positions.flatMap((p) => (p.x != null && p.y != null && (!ids || p.steamId === ids) ? [{ x: p.x, y: p.y, side: "CT" as const, name: names[p.steamId] }] : []));
  if (w.kind === "alone") {
    const round = typicalSetup(w.rounds) ?? w.rounds[0];
    return { round, players: standing(round), lines: [], bomb: null };
  }

  const place = (p: string | null) => (w.kind === "awp" ? ctSpotOf(lanes, p ?? "") : null) ?? shortPlace(lanes, p ?? "");
  const afterPlant = (r: RoundBreakdown) => r.duels.filter((d) => d.k && r.plantS != null && d.s >= r.plantS);
  const single = w.kind === "retake" || w.kind === "postPlant";
  const round = single ? w.rounds.reduce((best, r) => (afterPlant(r).length > afterPlant(best).length ? r : best)) : w.rounds[0];
  const duels = single
    ? afterPlant(round)
    : w.rounds.flatMap((r) =>
        r.duels.filter(
          (d) => d.k && !d.ours && d.killer && place(d.kPlace) === w.params.place && (w.kind === "awp" ? d.killer === w.params.steamId && /awp/i.test(d.weapon) : d.s <= EARLY_S)
        )
      );
  const shown = duels.slice(0, MAX_DUELS);
  const theirs = w.side;
  const ours = theirs === "CT" ? "T" : "CT";
  const named = new Set<string>();
  const players = shown.map((d): PlayMapPlayer => {
    const name = named.has(d.killer ?? "") ? undefined : names[d.killer ?? ""];
    named.add(d.killer ?? "");
    return { x: d.k![0], y: d.k![1], side: d.ours ? ours : theirs, name };
  });
  return {
    round,
    players: players.length > 0 ? players : standing(round, w.params.steamId ?? "-"),
    lines: shown.map((d) => ({ from: d.k!, to: d.v, cross: d.ours ? theirs : ours })),
    bomb: single ? round.plantAt : null,
  };
}

/** At most three things a captain says out loud before the match, with an answer where their rounds back it. */
export function WatchList({ ctx, watch }: { ctx: SheetContext; watch: Watch[] }) {
  return (
    <ol className="flex min-w-0 grow flex-col divide-y divide-[var(--border)]">
      {watch.map((w) => (
        <WatchItem key={w.kind} ctx={ctx} w={w} />
      ))}
    </ol>
  );
}

const EFFECT = "mt-0.5 text-sm leading-snug text-[var(--text-secondary)]";

function WatchItem({ ctx, w }: { ctx: SheetContext; w: Watch }) {
  const { t } = ctx;
  const view = watchView(t, ctx.lanes, ctx.names, w);
  const { round, players, lines, bomb } = watchPicture(ctx, w);
  return (
    <Fold>
      <li className="flex min-w-0 grow flex-col">
        <div className="flex min-w-0 grow flex-col justify-center gap-2 px-3 py-2.5 sm:px-5">
          <div className="relative -mx-3 -my-2.5 grid min-w-0 grid-cols-[84px_minmax(0,1fr)] gap-x-2 px-3 py-2.5 @[40rem]/studio:m-0 @[40rem]/studio:p-0">
            <div>
              <b className="block font-mono text-[28px] font-semibold leading-none tracking-[-0.05em] tabular-nums" style={{ color: SIDE_VAR[w.side] }}>
                {view.value}
              </b>
              <span className="mt-1 block whitespace-nowrap font-mono text-xs leading-none text-[var(--text-secondary)]">{view.unit}</span>
            </div>
            <div className="min-w-0">
              <h3 className="pr-5 font-display text-[17px] font-semibold leading-tight @[40rem]/studio:pr-0">{view.title}</h3>
              {view.effect &&
                (view.answer ? (
                  <FoldBody wide className={EFFECT}>
                    {view.effect}
                  </FoldBody>
                ) : (
                  <p className={EFFECT}>{view.effect}</p>
                ))}
              {view.answer && (
                <b className="mt-1 flex items-start gap-1.5 text-[15px] font-semibold leading-tight">
                  <ArrowRight aria-hidden className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--text-secondary)]" />
                  {view.answer}
                </b>
              )}
            </div>
            <FoldCover title={view.answer ? `${view.title}: ${view.answer}` : view.title} />
          </div>
          <FoldBody wide className="relative max-[40rem]:mt-2.5">
            <div className="flex items-center justify-end gap-2">
              {players.length > 0 && <MapToggle title={view.title} />}
              <ReplayLink target={{ matchId: round.matchId, round: round.round, tick: round.tick }} />
              <AddToPlan map={ctx.map} side={w.side === "CT" ? "T" : "CT"} text={view.answer ?? view.title} />
            </div>
          </FoldBody>
        </div>
        {players.length > 0 && (
          <FoldBody>
            <PlayMap map={ctx.map} label={view.title} size="sm" focus="marks" aspect={1.3} callouts={ctx.callouts} players={players} lines={lines} bomb={bomb} />
          </FoldBody>
        )}
      </li>
    </Fold>
  );
}
