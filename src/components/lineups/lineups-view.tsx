"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { ArrowLeft, ChevronDown, Download, Target } from "lucide-react";
import { GrenadeIcon } from "@/components/maps/utility-icons";
import { Panel, Studio, StudioColumns, StudioHeader } from "@/components/studio";
import { EmptyState, InfoPopover, LinkTabs, buttonVariants, type LinkTab } from "@/components/ui";
import type { RadarConfig } from "@/lib/canvas/radar";
import type { GrenadeKind } from "@/lib/analysis/utility";
import { grenadeStyle } from "@/lib/canvas/palette";
import { useT } from "@/lib/i18n/client";
import { cfgHref, MAX_CFG_LINEUPS } from "@/lib/training/cfg";
import { cn } from "@/lib/utils/cn";
import type { DetailContext } from "./lineup-detail";
import { LineupMap } from "./lineup-map";
import { LineupRow } from "./lineup-row";
import { rowFacts, tellApart } from "./row-text";
import type { LineupItem, Px } from "./types";

const TYPES: GrenadeKind[] = ["SMOKE", "FLASH", "HE", "MOLOTOV"];
/** A list this short opens its first row; a longer one starts as an overview. */
const SHORT_LIST = 8;

export interface Picker {
  label: string;
  value: string;
  options: Array<{ value: string; label: string; href: string }>;
}

export interface ListSection {
  id: string;
  title: string;
  items: LineupItem[];
  /** Next to the title, unless the header already says it ("22", "60 z 72"). */
  count?: string;
  info?: string;
}

/** The big number of the header. */
export interface Hero {
  value: string;
  /** "2/5". */
  of?: number;
  unit: string;
  /** Whose: a lineup or a team. */
  who?: string;
}

interface Props {
  title: string;
  hero: Hero | null;
  /** Matches whose throws are not counted yet. */
  pending?: number;
  /** Lineups of the set nobody here may see: thrown only in other people's matches. */
  hidden?: number;
  map: Picker;
  tabs: LinkTab[];
  /** Match, team: whatever narrows the open tab. */
  pickers: Picker[];
  choices: Array<{ label: string; href: string; active: boolean }>;
  choicesLabel: string;
  sections: ListSection[];
  mapName: string;
  /** Twice the same way: folded under the list. */
  pairs: LineupItem[];
  roster?: Array<{ steamId: string; name: string }>;
  config: RadarConfig | null;
  mark: Px | null;
  mapLabel: string;
  ctx: DetailContext;
  back: { href: string; label: string } | null;
  empty: { title: string; text: string; href?: string; cta?: string };
  /** The download, made of the rows one can see. */
  cfg: { file: string; exec: string } | null;
  /** Key of the row to open and scroll to (a link from /grenades). */
  open?: string;
}

const field =
  "h-10 min-w-0 max-w-full rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-3 text-sm text-[var(--text-primary)] focus-visible:border-[var(--accent)] focus-visible:outline-none pointer-coarse:h-11";

/** /lineups: the list on the left, the same lineups on the map on the right; both share one selection. */
export function LineupsView(p: Props) {
  const t = useT();
  const [hidden, setHidden] = useState<readonly GrenadeKind[]>([]);
  const [showPairs, setShowPairs] = useState(false);
  const listed = p.sections.flatMap((s) => s.items);
  // A phone has no room for an opened row before the list is seen: it starts shut there.
  const [auto, setAuto] = useState(!p.open && listed.length > 0 && listed.length <= SHORT_LIST && !listed[0].note);
  const [picked, setPicked] = useState<string | null>(p.open ?? (auto || listed[0]?.note ? listed[0].key : null));
  useEffect(() => {
    setAuto(false);
    if (auto && matchMedia("(max-width: 639px)").matches) setPicked(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, after the first paint
  }, []);
  useEffect(() => {
    if (p.open) document.getElementById(`lineup-${p.open}`)?.scrollIntoView({ block: "start" });
  }, [p.open]);

  const every = useMemo(() => [...p.sections.flatMap((s) => s.items), ...p.pairs], [p.sections, p.pairs]);
  const fits = (i: LineupItem) => !hidden.includes(i.type);
  const sections = p.sections.map((s) => ({ ...s, items: s.items.filter(fits) })).filter((s) => s.items.length > 0);
  const pairs = p.pairs.filter(fits);
  const items = sections.flatMap((s) => s.items);
  const selected = every.some((i) => i.key === picked && fits(i)) ? picked : null;
  const pairOpen = showPairs || pairs.some((i) => i.key === selected);
  // The rows one can see now, so the numbers match the list and the map.
  const onList = pairOpen ? every : p.sections.flatMap((s) => s.items);

  /** From the list and from the map alike; shutting a row leaves the page where it is. */
  const select = (key: string | null) => {
    setPicked(key);
    if (key) requestAnimationFrame(() => document.getElementById(`lineup-${key}`)?.scrollIntoView({ block: "nearest", behavior: "smooth" }));
  };
  // The map's circles carry the numbers of the rows, and a filter doesn't change them.
  const no = useMemo(() => new Map(every.map((i, n) => [i.key, n + 1])), [every]);
  // The list needs no word because of a pair folded under it; the pairs are told apart from both.
  const tags = useMemo(() => {
    const rows = every.map((i) => rowFacts(i, t, !!p.roster));
    const list = rows.slice(0, rows.length - p.pairs.length);
    const all = tellApart(rows);
    for (const { key } of list) all.delete(key);
    return new Map([...all, ...tellApart(list)]);
  }, [every, t, p.roster, p.pairs]);
  const row = (i: LineupItem) => (
    <LineupRow key={i.key} id={`lineup-${i.key}`} no={no.get(i.key)!} tag={tags.get(i.key)} item={i} open={i.key === selected} shutOnPhone={auto} onToggle={() => select(i.key === selected ? null : i.key)} ctx={p.ctx} roster={p.roster} />
  );

  const typeFilter = (
    <div role="group" aria-label={t("lineups.type")} className="ml-auto flex gap-1 py-1 sm:gap-1.5">
      {TYPES.map((ty) => {
        const n = onList.filter((i) => i.type === ty).length;
        const off = hidden.includes(ty);
        const label = `${grenadeStyle(ty).label}: ${t("lineups.rowCount", { n })}`;
        return (
          <button
            key={ty}
            type="button"
            aria-pressed={!off && n > 0}
            aria-label={label}
            title={label}
            disabled={n === 0}
            onClick={() => setHidden(off ? hidden.filter((x) => x !== ty) : [...hidden, ty])}
            className={cn(
              "flex h-9 items-center gap-1.5 rounded-lg border px-2 font-mono text-sm tabular-nums transition-colors focus-visible:shadow-[0_0_0_3px_var(--accent-glow)] focus-visible:outline-none sm:px-2.5 pointer-coarse:h-11",
              off || n === 0 ? "border-[var(--border)] text-[var(--text-tertiary)] opacity-60" : "border-[var(--accent)] bg-[var(--accent-muted)] text-[var(--text-primary)]"
            )}
          >
            <GrenadeIcon type={ty} />
            {n}
          </button>
        );
      })}
    </div>
  );

  const leftIds = sections.length > 0 ? sections.map((s) => s.id) : ["lineups.list"];
  const pairsBlock = pairs.length > 0 && (
    <div className="border-t border-[var(--border)]">
      <button
        type="button"
        onClick={() => setShowPairs(!pairOpen)}
        aria-expanded={pairOpen}
        className="flex min-h-12 w-full items-center gap-2 px-3 text-left text-sm text-[var(--text-secondary)] hover:text-[var(--text-primary)] focus-visible:shadow-[inset_0_0_0_2px_var(--accent)] focus-visible:outline-none sm:px-5"
      >
        <span className="font-mono font-semibold text-[var(--text-primary)]">{pairs.length}</span>
        {t("lineups.pairs")}
        <ChevronDown aria-hidden className={cn("ml-auto h-4 w-4 transition-transform", pairOpen && "rotate-180")} />
      </button>
      {pairOpen && <ol className="border-t border-[var(--border)]">{pairs.map(row)}</ol>}
    </div>
  );
  // Out of the config: what one spot can't repeat (a run-up), and what is to be changed.
  const inCfg = [...items, ...(pairOpen ? pairs : [])].filter((i) => i.setpos && i.change === 0).map((i) => ({ key: i.key, no: no.get(i.key)! }));
  const cfg = p.cfg && inCfg.length > 0 && (
    <details className="group border-t border-[var(--border)] px-3 text-sm sm:px-5">
      <summary className="flex min-h-12 cursor-pointer list-none items-center gap-2 text-[var(--text-secondary)] hover:text-[var(--text-primary)] [&::-webkit-details-marker]:hidden">
        {t("lineups.cfg")}
        <span className="font-mono text-[var(--text-tertiary)]">{inCfg.length > MAX_CFG_LINEUPS ? t("lineups.cfgCut", { n: MAX_CFG_LINEUPS, total: inCfg.length }) : inCfg.length}</span>
        <ChevronDown aria-hidden className="ml-auto h-4 w-4 transition-transform group-open:rotate-180" />
      </summary>
      <div className="flex items-center gap-2 pb-3">
        <a href={cfgHref(p.ctx.map, inCfg)} download={p.cfg.file} className={buttonVariants({ variant: "secondary", size: "sm" })}>
          <Download className="h-3.5 w-3.5" aria-hidden />
          {t("lineups.downloadCfg")}
        </a>
        <InfoPopover label={t("lineups.cfg")}>{t("lineups.cfgHint", { exec: p.cfg.exec })}</InfoPopover>
      </div>
    </details>
  );

  return (
    <Studio>
      <StudioHeader
        title={
          <span className="flex items-center gap-2">
            {p.title}
            {/* A phone has one line for the title and the number. */}
            {p.hero && <HeroNumber hero={p.hero} className="normal-case tracking-normal @[45rem]/studio:hidden" />}
          </span>
        }
        center={p.hero ? <HeroNumber hero={p.hero} className="hidden @[45rem]/studio:flex" /> : undefined}
        meta={<PickerSelect picker={p.map} />}
      />
      <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2 border-b border-[var(--border)] px-3 sm:px-5">
        <LinkTabs label={p.title} items={p.tabs} className="-mb-px border-b-0" />
        <div className="flex min-w-0 max-sm:w-full items-center gap-2 pb-2 empty:hidden sm:ml-auto md:py-1.5">
          {p.pickers.map((x) => (
            <PickerSelect key={x.label} picker={x} />
          ))}
          {p.choices.length > 0 && (
            <nav aria-label={p.choicesLabel} className="flex min-w-0 max-sm:grow rounded-lg border border-[var(--border)] p-0.5">
              {p.choices.map((c) => (
                <Link
                  key={c.href}
                  href={c.href}
                  scroll={false}
                  aria-current={c.active ? "true" : undefined}
                  className={cn(
                    "flex min-h-9 min-w-0 items-center justify-center rounded-md px-2 text-sm max-sm:basis-1/3 max-sm:grow sm:max-w-36 sm:px-3 font-semibold focus-visible:shadow-[0_0_0_3px_var(--accent-glow)] focus-visible:outline-none pointer-coarse:min-h-10",
                    c.active ? "bg-[var(--surface-3)] text-[var(--text-primary)]" : "text-[var(--text-tertiary)] hover:text-[var(--text-secondary)]"
                  )}
                >
                  <span className="truncate">{c.label}</span>
                </Link>
              ))}
            </nav>
          )}
        </div>
      </div>
      {!!p.pending && <p className="border-b border-[var(--border)] px-3 py-2 text-[13px] text-[var(--text-secondary)] sm:px-5">{t("lineups.pending", { n: p.pending })}</p>}
      {!!p.hidden && <p className="border-b border-[var(--border)] px-3 py-2 text-[13px] text-[var(--text-secondary)] sm:px-5">{t("lineups.hiddenInSet", { n: p.hidden })}</p>}
      {p.back && (
        <div className="border-b border-[var(--border)] px-3 py-1.5 sm:px-5">
          <Link href={p.back.href} className={buttonVariants({ variant: "ghost", size: "sm", className: "-ml-2" })}>
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden />
            {p.back.label}
          </Link>
        </div>
      )}

      {every.length === 0 && !p.mark ? (
        <EmptyState
          className="rounded-none border-0 bg-transparent"
          icon={Target}
          title={p.empty.title}
          description={p.empty.text}
          action={
            p.empty.href && (
              <Link href={p.empty.href} className={buttonVariants({ variant: "cta" })}>
                {p.empty.cta}
              </Link>
            )
          }
        />
      ) : (
        <StudioColumns
          // On a phone the map comes first: it answers "where" before the list says "how often".
          className="[&>*:last-child]:order-first @[60rem]/studio:[&>*:last-child]:order-none"
          left={{
            panels: leftIds,
            content:
              sections.length > 0 ? (
                <>
                  {sections.map((s, n) => (
                    <Panel
                      key={s.id}
                      id={s.id}
                      title={s.title}
                      className="grow-0"
                      summary={(hidden.length === 0 && s.count) || s.items.length}
                      actions={
                        <>
                          {s.count && <span className="font-mono text-sm font-semibold tabular-nums">{hidden.length > 0 ? s.items.length : s.count}</span>}
                          {s.info && <InfoPopover label={s.title} className="ml-auto">{s.info}</InfoPopover>}
                        </>
                      }
                    >
                      <ol>{s.items.map(row)}</ol>
                      {n === sections.length - 1 && pairsBlock}
                      {n === sections.length - 1 && cfg}
                    </Panel>
                  ))}
                </>
              ) : (
                <Panel id="lineups.list" title={p.title} className="grow-0" summary={0}>
                  <p className="px-3 py-4 text-sm text-[var(--text-secondary)] sm:px-5">{every.length === 0 ? p.empty.text : hidden.length > 0 ? t("lineups.emptyFiltered") : t("lineups.noneRepeated")}</p>
                  {pairsBlock}
                </Panel>
              ),
          }}
          right={{
            panels: ["lineups.map"],
            content: (
              <Panel id="lineups.map" title={t("lineups.map")} summary={items.length} actions={typeFilter}>
                {p.config ? (
                  // Every type switched off: a phone keeps the switches, not an empty map.
                  <div className={cn("flex grow flex-col", items.length === 0 && !p.mark && "max-sm:hidden")}>
                    <LineupMap config={p.config} mapName={p.mapName} items={items} minor={pairOpen ? pairs : undefined} area={onList} no={no} selected={selected} onSelect={select} mark={p.mark} label={p.mapLabel} />
                  </div>
                ) : (
                  <p className="px-5 py-4 text-sm text-[var(--text-secondary)]">{t("lineups.noRadar")}</p>
                )}
              </Panel>
            ),
          }}
        />
      )}
    </Studio>
  );
}

function HeroNumber({ hero, className }: { hero: Hero; className: string }) {
  return (
    <span className={cn("flex min-w-0 items-center gap-1 whitespace-nowrap font-sans sm:gap-2.5", className)}>
      <span className={cn(hero.of === undefined ? "text-[26px]" : "text-[20px]", "font-mono font-semibold tracking-[-0.04em] tabular-nums sm:text-[44px] leading-none sm:leading-none")}>
        {hero.value}
        {hero.of !== undefined && <span className="text-[var(--text-tertiary)]">/{hero.of}</span>}
      </span>
      <span className="min-w-0 text-xs font-normal leading-tight text-[var(--text-secondary)] sm:text-sm">
        <span className="block truncate @max-[45rem]/studio:whitespace-normal">{hero.unit}</span>
        {hero.who && <span className="block max-w-56 truncate text-[var(--text-primary)] @max-[45rem]/studio:hidden">{hero.who}</span>}
      </span>
    </span>
  );
}

function PickerSelect({ picker }: { picker: Picker }) {
  const router = useRouter();
  return (
    <select
      aria-label={picker.label}
      className={field}
      value={picker.value}
      onChange={(e) => {
        const next = picker.options.find((o) => o.value === e.target.value);
        if (next) router.push(next.href, { scroll: false });
      }}
    >
      {picker.options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  );
}
