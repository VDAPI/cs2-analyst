"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { ArrowLeft, ChevronDown, Download, Target } from "lucide-react";
import { Panel, Studio, StudioColumns, StudioHeader } from "@/components/studio";
import { EmptyState, InfoPopover, LinkTabs, buttonVariants, type LinkTab } from "@/components/ui";
import type { RadarConfig } from "@/lib/canvas/radar";
import type { RadarCrop } from "@/lib/studio/radar-crop";
import type { GrenadeKind } from "@/lib/analysis/utility";
import { grenadeStyle } from "@/lib/canvas/palette";
import { useT } from "@/lib/i18n/client";
import { cn } from "@/lib/utils/cn";
import { GrenadeIcon } from "./grenade-icon";
import type { DetailContext } from "./lineup-detail";
import { LineupMap } from "./lineup-map";
import { LineupRow } from "./lineup-row";
import type { LineupItem, Px } from "./types";

const TYPES: GrenadeKind[] = ["SMOKE", "FLASH", "MOLOTOV", "HE"];

export interface Picker {
  label: string;
  value: string;
  options: Array<{ value: string; label: string; href: string }>;
}

export interface ListSection {
  id: string;
  title: string;
  items: LineupItem[];
  /** Result next to the title ("1/5"). */
  summary?: string;
  info?: string;
}

interface Props {
  title: string;
  map: Picker;
  tabs: LinkTab[];
  /** Match, team: whatever narrows the open tab. */
  pickers: Picker[];
  choices: Array<{ label: string; href: string; active: boolean }>;
  choicesLabel: string;
  sections: ListSection[];
  /** Twice the same way: folded under the list. */
  pairs: LineupItem[];
  roster?: Array<{ steamId: string; name: string }>;
  config: RadarConfig | null;
  crop: RadarCrop;
  mark: Px | null;
  mapLabel: string;
  ctx: DetailContext;
  back: { href: string; label: string } | null;
  empty: { title: string; text: string; href?: string; cta?: string };
  cfg: { href: string; file: string; exec: string; shown: number; total: number } | null;
}

const field =
  "h-10 min-w-0 max-w-full rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-3 text-sm text-[var(--text-primary)] focus-visible:border-[var(--accent)] focus-visible:outline-none pointer-coarse:h-11";

/** /lineups: the list on the left, the same lineups on the map on the right; both share one selection. */
export function LineupsView(p: Props) {
  const t = useT();
  const [type, setType] = useState<GrenadeKind | null>(null);
  const [showPairs, setShowPairs] = useState(false);
  const first = p.sections.flatMap((s) => s.items)[0]?.key ?? null;
  const [picked, setPicked] = useState<string | null>(first);

  const every = useMemo(() => [...p.sections.flatMap((s) => s.items), ...p.pairs], [p.sections, p.pairs]);
  const fits = (i: LineupItem) => !type || i.type === type;
  const sections = p.sections.map((s) => ({ ...s, items: s.items.filter(fits) })).filter((s) => s.items.length > 0);
  const pairs = p.pairs.filter(fits);
  const items = sections.flatMap((s) => s.items);
  const selected = every.some((i) => i.key === picked && fits(i)) ? picked : null;
  const pairOpen = showPairs || pairs.some((i) => i.key === selected);
  const count = (ty: GrenadeKind) => every.filter((i) => i.type === ty).length;

  const select = (key: string) => {
    setPicked(key);
    requestAnimationFrame(() => document.getElementById(`lineup-${key}`)?.scrollIntoView({ block: "nearest", behavior: "smooth" }));
  };
  const row = (i: LineupItem) => (
    <LineupRow key={i.key} id={`lineup-${i.key}`} item={i} open={i.key === selected} onToggle={() => setPicked(i.key === selected ? null : i.key)} ctx={p.ctx} roster={p.roster} />
  );

  const typeFilter = (
    <div role="group" aria-label={t("lineups.type")} className="ml-auto flex gap-1 py-1">
      {TYPES.map((ty) => {
        const n = count(ty);
        return (
          <button
            key={ty}
            type="button"
            aria-pressed={type === ty}
            aria-label={`${grenadeStyle(ty).label}: ${n}`}
            disabled={n === 0}
            onClick={() => setType(type === ty ? null : ty)}
            className={cn(
              "flex h-9 items-center gap-1.5 rounded-lg border px-2 sm:px-2.5 font-mono text-sm tabular-nums transition-colors focus-visible:shadow-[0_0_0_3px_var(--accent-glow)] focus-visible:outline-none disabled:opacity-40 pointer-coarse:h-11",
              type === ty ? "border-[var(--border-active)] bg-[var(--accent-muted)] text-[var(--text-primary)]" : "border-[var(--border)] text-[var(--text-secondary)] hover:border-[var(--border-hover)]"
            )}
          >
            <GrenadeIcon type={ty} className="h-4 w-4" />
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
  const cfg = p.cfg && (
    <details className="group border-t border-[var(--border)] px-3 text-sm sm:px-5">
      <summary className="flex min-h-12 cursor-pointer list-none items-center gap-2 text-[var(--text-secondary)] hover:text-[var(--text-primary)] [&::-webkit-details-marker]:hidden">
        {t("lineups.cfg")}
        <span className="font-mono text-[var(--text-tertiary)]">{p.cfg.shown < p.cfg.total ? t("lineups.cfgCut", { n: p.cfg.shown, total: p.cfg.total }) : p.cfg.total}</span>
        <ChevronDown aria-hidden className="ml-auto h-4 w-4 transition-transform group-open:rotate-180" />
      </summary>
      <div className="flex items-center gap-2 pb-3">
        <a href={p.cfg.href} download={p.cfg.file} className={buttonVariants({ variant: "secondary", size: "sm" })}>
          <Download className="h-3.5 w-3.5" aria-hidden />
          {t("lineups.downloadCfg")}
        </a>
        <InfoPopover label={t("lineups.cfg")}>{t("lineups.cfgHint", { exec: p.cfg.exec })}</InfoPopover>
      </div>
    </details>
  );

  return (
    <Studio>
      <StudioHeader title={p.title} meta={<PickerSelect picker={p.map} />} />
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
                      summary={s.summary ?? s.items.length}
                      actions={
                        <>
                          <span className="font-mono text-sm font-semibold tabular-nums">{s.summary ?? s.items.length}</span>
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
                  <p className="px-3 py-4 text-sm text-[var(--text-secondary)] sm:px-5">{every.length === 0 ? p.empty.text : type ? t("lineups.emptyFiltered") : t("lineups.noneRepeated")}</p>
                  {pairsBlock}
                </Panel>
              ),
          }}
          right={{
            panels: ["lineups.map"],
            content: (
              <Panel id="lineups.map" title={t("lineups.map")} summary={items.length} actions={typeFilter}>
                {p.config ? (
                  <LineupMap config={p.config} crop={p.crop} items={items} minor={pairs} selected={selected} onSelect={select} mark={p.mark} label={p.mapLabel} />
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
