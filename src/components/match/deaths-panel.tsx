"use client";

import { useMemo, useState } from "react";
import { ListFilter, Play, X } from "lucide-react";
import { Panel } from "@/components/studio";
import { InfoPopover } from "@/components/ui";
import type { RadarConfig } from "@/lib/canvas/radar";
import type { DeathPattern, DeathPatterns } from "@/lib/findings/deaths";
import { useLocale, useT } from "@/lib/i18n/client";
import type { Locale } from "@/lib/i18n/config";
import type { TFunction } from "@/lib/i18n/format";
import type { RadarCrop } from "@/lib/studio/radar-crop";
import { cn } from "@/lib/utils/cn";
import { DeathMap } from "./death-map";
import { DeathRow, placeText } from "./death-list";
import { num } from "./situation-metric";
import { isolate, Nums } from "./situation-parts";
import type { DeathView } from "./situation-view";

/** Rows that fit next to the map. */
const BESIDE = 8;
/** One more than that is simply shown: a button would take as much room. */
const SLACK = 1;
/** Up to this many deaths in the whole match: a smaller map and taller rows, so neither side is left empty. */
const FEW = 5;
const FEW_MAP_PX = 340;
/** One or two deaths need no map to compare them on: the rows say it all, the clip shows the rest. */
const NO_MAP = 2;
/** Up to this many patterns, each has room to say in which rounds it happened. */
const WIDE_TILES = 2;

/** A filter in the panel's head. */
const CHIP =
  "relative flex h-8 items-center gap-1.5 whitespace-nowrap rounded-md px-2.5 text-[13px] ring-1 ring-inset ring-[var(--border)] font-semibold transition-colors duration-150 hover:bg-[var(--surface-3)] focus-visible:shadow-[inset_0_0_0_2px_var(--accent)] focus-visible:outline-none pointer-coarse:after:absolute pointer-coarse:after:-inset-x-0.5 pointer-coarse:after:-inset-y-1.5";

/** A tile's words: what the deaths share, and what makes the number stand out. */
function patternText(p: DeathPattern, t: TFunction, locale: Locale): { title: string; sub: string } {
  switch (p.kind) {
    case "killer": {
      return { title: p.name, sub: p.rest ? t("raport.smierci.pattern.killerRest", { n: p.rest }) : t("raport.smierci.pattern.killerOnly") };
    }
    case "place":
      return {
        title: placeText(p.name, t),
        sub: p.next ? t("raport.smierci.pattern.placeNext", { name: isolate(placeText(p.next.name, t)), n: p.next.n }) : t("raport.smierci.pattern.placeOnly"),
      };
    case "first":
      return { title: t("raport.smierci.pattern.first"), sub: t("raport.smierci.pattern.firstRest", { n: num(p.others, locale) }) };
    case "mistake":
      return { title: t("raport.smierci.pattern.mistake"), sub: t("raport.smierci.pattern.mistakeTop", { name: isolate(p.top.name), n: p.top.n }) };
    default:
      return {
        title: t(`raport.smierci.pattern.${p.kind}`),
        sub: t("raport.smierci.pattern.shareRest", { own: Math.round(p.share * 100), others: Math.round(p.others * 100) }),
      };
  }
}

/**
 * Every death of one player in a match: what they have in common on top (each
 * a filter), the map and the list as one thing below. Pointing at a row draws
 * its line on the map and the other way round; both open the clip.
 */
export function DeathsPanel({
  id,
  deaths,
  patterns,
  mapConfig,
  crop,
  onWatch,
}: {
  /** Panel id, "<screen>.<section>". */
  id: string;
  deaths: DeathView[];
  patterns: DeathPatterns;
  mapConfig: RadarConfig | null;
  crop: RadarCrop;
  /** Opens a clip; `keys` is the list its arrows step through. */
  onWatch: (key: string, keys: string[]) => void;
}) {
  const t = useT();
  const locale = useLocale();
  const [side, setSide] = useState<"CT" | "T" | null>(null);
  const [kind, setKind] = useState<DeathPattern["kind"] | null>(null);
  const [active, setActive] = useState<string | null>(null);
  const [open, setOpen] = useState(false);

  const tiles = patterns[side ?? "all"];
  const pattern = tiles.find((p) => p.kind === kind) ?? null;
  const shown = useMemo(
    () => deaths.filter((d) => (side == null || d.side === side) && (pattern == null || pattern.keys.includes(d.key))),
    [deaths, side, pattern]
  );
  const picked = useMemo(() => (shown.length === deaths.length ? null : new Set(shown.map((d) => d.key))), [shown, deaths]);
  const keys = shown.map((d) => d.key);
  const beside = shown.length <= BESIDE + SLACK ? shown : shown.slice(0, BESIDE);
  const rest = shown.slice(beside.length);
  const few = deaths.length <= FEW;
  const withMap = mapConfig != null && deaths.length > NO_MAP;
  const roundOf = new Map(deaths.map((d) => [d.key, d.round]));
  const count = (s: "CT" | "T") => deaths.filter((d) => d.side === s).length;
  const row = (d: DeathView, className?: string) => (
    <DeathRow key={d.key} death={d} active={d.key === active} onActive={setActive} onWatch={(key) => onWatch(key, keys)} className={className} />
  );
  const reset = () => {
    setSide(null);
    setKind(null);
  };

  if (deaths.length === 0) {
    return (
      <Panel id={id} title={t("raport.smierci.title")} summary={0}>
        <p className="px-3 py-4 text-sm text-[var(--text-secondary)] sm:px-5">{t("raport.smierci.none")}</p>
      </Panel>
    );
  }

  const [first] = patterns.all;
  // On its own it would only repeat the causes on top: a filter next to the sides is enough.
  const alone = patterns.all.length === 1 && patterns.all[0].kind === "mistake" ? tiles.find((p) => p.kind === "mistake") : undefined;
  const expanded = open && rest.length > 0;
  // Under the last row: beside the map, or below the rest of the list once it is open.
  const footer = (picked != null || rest.length > 0) && (
    <div className="flex border-t border-[var(--border)] text-sm text-[var(--text-secondary)]">
      {picked != null && (
        <FootButton onClick={() => onWatch(keys[0], keys)}>
          <Play className="h-3.5 w-3.5 fill-current" aria-hidden />
          {t("raport.smierci.watch")} <span className="font-mono">{shown.length}</span>
        </FootButton>
      )}
      {rest.length > 0 ? (
        <FootButton onClick={() => setOpen(!open)}>
          {open ? t("raport.smierci.showLess") : <>{t("raport.smierci.showAll")} <span className="font-mono">{shown.length}</span></>}
        </FootButton>
      ) : (
        <FootButton onClick={reset}>
          {t("raport.smierci.all")} <span className="font-mono">{deaths.length}</span>
        </FootButton>
      )}
    </div>
  );
  return (
    <Panel
      id={id}
      title={t("raport.smierci.title")}
      summary={
        <>
          {first && (
            <span className="min-w-0 truncate font-sans font-normal text-[var(--text-secondary)]">
              <span className="font-mono">{first.keys.length}×</span> {patternText(first, t, locale).title}
            </span>
          )}
          {deaths.length}
        </>
      }
      actions={
        <>
          <span className="font-mono text-base font-semibold tabular-nums">{deaths.length}</span>
          {patterns.all.length > 0 && <InfoPopover label={t("raport.wspolne.info")}>{t("raport.smierci.info")}</InfoPopover>}
          {alone && tiles.length === 1 && (
            <button
              type="button"
              aria-pressed={alone === pattern}
              onClick={() => {
                setKind(alone === pattern ? null : alone.kind);
                setOpen(false);
              }}
              className={cn(CHIP, "ml-auto", alone === pattern && "bg-[var(--accent-muted)] ring-[var(--accent)]")}
            >
              <span aria-hidden className="h-2.5 w-2.5 rounded-full border-2 border-[var(--mistake)]" />
              {patternText(alone, t, locale).title}
              <span className="font-mono font-normal tabular-nums text-[var(--text-secondary)]">{alone.keys.length}</span>
            </button>
          )}
          {count("CT") > 0 && count("T") > 0 && (
            <span className={cn("flex gap-1.5", !(alone && tiles.length === 1) && "ml-auto")}>
              {(["CT", "T"] as const).map((s) => (
                <button
                  key={s}
                  type="button"
                  aria-pressed={side === s}
                  aria-label={t("raport.smierci.side", { side: s, n: count(s) })}
                  onClick={() => {
                    setSide(side === s ? null : s);
                    setOpen(false);
                  }}
                  className={cn(
                    CHIP,
                    side === s && "bg-[var(--accent-muted)] ring-[var(--accent)]",
                    side != null && side !== s && "text-[var(--text-tertiary)]"
                  )}
                >
                  <span aria-hidden className={cn("h-2.5 w-2.5 rounded-full", s === "CT" ? "bg-[var(--ct-blue)]" : "bg-[var(--t-gold)]")} />
                  {s}
                  <span className="font-mono font-normal tabular-nums text-[var(--text-secondary)]">{count(s)}</span>
                </button>
              ))}
            </span>
          )}
        </>
      }
    >
      {tiles.length > 0 && !(alone && tiles.length === 1) && (
        <div
          role="group"
          aria-label={t("raport.smierci.patterns")}
          className="grid grid-cols-2 gap-px border-b border-[var(--border)] bg-[var(--border)] @[60rem]/studio:auto-cols-fr @[60rem]/studio:grid-flow-col @[60rem]/studio:grid-cols-none"
        >
          {tiles.map((p) => (
            <PatternTile
              key={p.kind}
              pattern={p}
              text={patternText(p, t, locale)}
              on={p === pattern}
              rounds={tiles.length <= WIDE_TILES ? p.keys.map((key) => roundOf.get(key)!) : null}
              onToggle={() => {
                setKind(p === pattern ? null : p.kind);
                setOpen(false);
              }}
            />
          ))}
        </div>
      )}

      <div className={cn("grid min-w-0 grid-cols-[minmax(0,1fr)] @[60rem]/studio:grid-cols-[minmax(0,1.12fr)_minmax(0,1fr)]")}>
        {withMap && (
          <DeathMap
            deaths={deaths}
            mapConfig={mapConfig}
            crop={crop}
            height={few ? FEW_MAP_PX : undefined}
            picked={picked}
            active={active}
            onActive={setActive}
            onWatch={(key) => onWatch(key, keys)}
            className="border-b border-[var(--border)] p-2 sm:p-3 @[60rem]/studio:border-b-0 @[60rem]/studio:border-r"
          />
        )}
        <div className={cn("flex min-w-0 flex-col", !withMap && "@[60rem]/studio:col-span-2")}>
          {withMap ? (
            <ul className={cn("flex grow flex-col divide-y divide-[var(--border)]", few && "justify-center")}>
              {beside.map((d) => row(d, cn("grow", few ? "max-h-24" : "@[60rem]/studio:max-h-14")))}
            </ul>
          ) : (
            <ul className="grid grid-cols-[minmax(0,1fr)] gap-px bg-[var(--border)] @[45rem]/studio:auto-cols-fr @[45rem]/studio:grid-flow-col @[45rem]/studio:grid-cols-none">
              {beside.map((d) => row(d))}
            </ul>
          )}
          {!expanded && footer}
        </div>
      </div>
      {expanded && (
        <ul className="grid grid-cols-[minmax(0,1fr)] gap-px border-t border-[var(--border)] bg-[var(--border)] @[45rem]/studio:grid-cols-2">
          {rest.map((d) => row(d, "last:odd:@[45rem]/studio:col-span-2"))}
        </ul>
      )}
      {expanded && footer}
    </Panel>
  );
}

function FootButton({ onClick, children }: { onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex h-11 flex-1 items-center justify-center gap-2 transition-colors duration-150 hover:bg-[var(--surface-2)] hover:text-[var(--text-primary)] focus-visible:shadow-[inset_0_0_0_2px_var(--accent)] focus-visible:outline-none"
    >
      {children}
    </button>
  );
}

function PatternTile({
  pattern: p,
  text,
  rounds,
  on,
  onToggle,
}: {
  pattern: DeathPattern;
  text: { title: string; sub: string };
  /** The rounds it happened in, when there is room for them. */
  rounds: number[] | null;
  on: boolean;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onToggle}
      className={cn(
        "group flex min-h-16 min-w-0 items-center gap-3 bg-[var(--surface-1)] px-3 py-2 text-left transition-colors duration-150 odd:last:col-span-2 hover:bg-[var(--surface-2)] focus-visible:shadow-[inset_0_0_0_2px_var(--accent)] focus-visible:outline-none sm:px-5 @[60rem]/studio:odd:last:col-span-1",
        on && "bg-[var(--surface-3)] shadow-[inset_0_-3px_0_var(--accent)]"
      )}
    >
      <span className={cn("shrink-0 font-mono text-[28px] font-semibold leading-none tracking-[-0.04em] tabular-nums", p.kind === "mistake" && "text-[var(--mistake)]")}>
        {p.keys.length}
      </span>
      <span className={cn("min-w-0", !rounds && "grow")}>
        <span className="line-clamp-2 text-sm font-semibold leading-[18px] [overflow-wrap:anywhere]">{text.title}</span>
        <span className="line-clamp-2 text-xs leading-4 text-[var(--text-secondary)]">
          <Nums>{text.sub}</Nums>
        </span>
      </span>
      {rounds && <span className="hidden min-w-0 grow truncate text-right font-mono text-[13px] tabular-nums text-[var(--text-secondary)] sm:block">{rounds.map((n) => `R${n}`).join(" ")}</span>}
      {on ? (
        <X className="ml-auto h-4 w-4 shrink-0 text-[var(--accent-hover)]" aria-hidden />
      ) : (
        <ListFilter className={cn("ml-auto h-4 w-4 shrink-0 text-[var(--text-tertiary)] transition-colors duration-150 group-hover:text-[var(--text-primary)]", !rounds && "hidden sm:block")} aria-hidden />
      )}
    </button>
  );
}
