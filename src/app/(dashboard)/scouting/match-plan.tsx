"use client";

import { ArrowUpRight, Crosshair, DoorOpen, Map as MapIcon, MapPin, Shield, Star, Swords, Target, TrendingDown, TrendingUp, UserX, type LucideIcon } from "lucide-react";
import { pluralForm } from "@/lib/i18n/format";
import { useLocale, useT } from "@/lib/i18n/client";
import { cn } from "@/lib/utils/cn";
import type { PlanItem, PlayerTag, Strong } from "@/lib/scouting/insights";

const fixed = (x: number) => x.toFixed(2);
const pct = (x: number) => `${Math.round(x * 100)}%`;

const PLAN_ICON: Record<PlanItem["kind"], { icon: LucideIcon; color: string }> = {
  target: { icon: Target, color: "text-[var(--good)]" },
  spot: { icon: MapPin, color: "text-[var(--ct-blue)]" },
  awp: { icon: Crosshair, color: "text-[var(--warning)]" },
  ours: { icon: Star, color: "text-[var(--good)]" },
  form: { icon: TrendingUp, color: "text-[var(--good)]" },
  newcomer: { icon: Shield, color: "text-[var(--accent)]" },
  cold: { icon: TrendingDown, color: "text-[var(--good)]" },
  noAwp: { icon: Crosshair, color: "text-[var(--good)]" },
  rare: { icon: UserX, color: "text-[var(--good)]" },
  weak: { icon: Target, color: "text-[var(--good)]" },
  open: { icon: DoorOpen, color: "text-[var(--good)]" },
  pairs: { icon: Swords, color: "text-[var(--warning)]" },
  site: { icon: ArrowUpRight, color: "text-[var(--t-gold)]" },
  help: { icon: Shield, color: "text-[var(--ct-blue)]" },
};

/** "Play through A on T"; duels of one player are advice for that player. */
function siteTitle(t: ReturnType<typeof useT>, item: Extract<PlanItem, { kind: "site" | "help" }>): string {
  const { kind, site, by, weak, strong } = item;
  if (by?.length === 1) return t(`scouting.do.${kind}One`, { site, name: by[0] });
  if (weak) return t("scouting.do.siteWeak", { site, name: weak });
  return strong ? t("scouting.do.siteStrong", { site, name: strong }) : t(`scouting.do.${kind}`, { site });
}

/** What the map can show: where the opponents stand on CT, or our duels on a side. */
export type MapView = "them" | "T" | "CT";

/** The picture behind a line, when there is one. */
function viewOf(item: PlanItem): MapView | null {
  if (item.kind === "site") return "T";
  if (item.kind === "help") return "CT";
  return item.kind === "target" || item.kind === "spot" || ("spot" in item && item.spot) ? "them" : null;
}

/** What to do in this lobby, each line with the number it comes from. */
export function MatchPlan({ plan, known, opened, onShow }: { /** The line whose picture is on the map. */ opened: PlanItem["kind"] | null; plan: PlanItem[]; known: boolean; onShow: ((view: MapView, item: PlanItem) => void) | null }) {
  const t = useT();
  const locale = useLocale();
  const here = (n: number) => (n > 0 ? t(`scouting.here.${pluralForm(locale, n)}`, { n }) : t("scouting.never"));
  const holder = (h: { name: string; tag?: PlayerTag; place: string; rounds: number; of: number }) =>
    `${h.name}${h.tag ? ` (${t(`scouting.tag.${h.tag}`)})` : ""}: ${t("scouting.fact.holds", { place: h.place, rounds: h.rounds, of: h.of })}`;
  const names = (list: string[]) => [list.slice(0, -1).join(", "), ...list.slice(-1)].filter(Boolean).join(` ${t("scouting.and")} `);
  const why = (p: Strong): string => {
    if (p.why === "elo") return t("scouting.fact.elo", { elo: p.elo, above: p.above });
    if (p.why === "hot") return t("scouting.fact.hot", { kd: fixed(p.kd), usual: fixed(p.usual) });
    const fact = p.why === "opener" ? t("scouting.fact.opener", { won: pct(p.won), n: p.n }) : `K/D ${fixed(p.kd)}`;
    return p.overall ? `${fact} (${t("scouting.allMaps")})` : fact;
  };
  const title = (item: PlanItem): string => {
    switch (item.kind) {
      case "target":
      case "spot":
        return t(`scouting.do.${item.kind}`, { name: item.name, place: item.place });
      case "awp":
        return item.spot?.sure ? t("scouting.do.awpSpot", { name: item.name, place: item.spot.place }) : t("scouting.do.awp", { name: item.name });
      case "open":
        return item.insteadOf
          ? t("scouting.do.openSwap", { name: item.name, other: item.insteadOf.name })
          : t("scouting.do.open", { name: item.name });
      case "site":
      case "help":
        return siteTitle(t, item);
      case "pairs":
        return t("scouting.do.pairs", { names: names(item.players.map((p) => p.name)) });
      case "noAwp":
        return t("scouting.do.noAwp");
      // Someone strong is or may be next to them.
      case "weak":
        return t(item.spot ? "scouting.do.weakSpot" : "scouting.do.weak", { name: item.name });
      default:
        return t(`scouting.do.${item.kind}`, { name: item.name });
    }
  };
  const fact = (item: PlanItem): string => {
    switch (item.kind) {
      case "target":
      case "spot":
        return `${item.kind === "target" ? `${t("scouting.tag.weak")} · ` : ""}${t("scouting.fact.spot", { rounds: item.rounds, of: item.of, kd: fixed(item.kd) })}`;
      case "awp":
        return (
          t("scouting.fact.awp", { share: pct(item.share) }) +
          (item.spot ? ` · ${t("scouting.fact.stands", { place: item.spot.place, rounds: item.spot.rounds, of: item.spot.of })}` : "")
        );
      case "rare":
      case "newcomer":
        return t("scouting.fact.fewer", { here: here(item.matches), others: item.others });
      case "form":
      case "cold":
        return t("scouting.fact.form", { kd: fixed(item.kd), usual: fixed(item.usual) });
      case "noAwp":
        return t("scouting.fact.noAwp", { share: pct(item.share) });
      case "ours":
      case "weak":
        return `${item.kind === "weak" && item.spot ? `${t("scouting.tag.weak")} · ` : ""}K/D ${fixed(item.kd)}${item.overall ? ` (${t("scouting.allMaps")})` : ""} · ${"spot" in item && item.spot ? t("scouting.fact.stands", { ...item.spot }) : here(item.matches)}`;
      case "open":
        return item.insteadOf
          ? t("scouting.fact.openSwap", { name: item.name, won: pct(item.won), other: item.insteadOf.name, otherWon: pct(item.insteadOf.won), n: item.n, otherN: item.insteadOf.n })
          : t("scouting.fact.open", { won: pct(item.won), n: item.n });
      case "pairs":
        return item.players.map((p) => (item.players.length > 1 ? `${p.name} ${why(p)}` : why(p))).join(" · ");
      default:
        return (
          t("scouting.fact.site", { won: pct(item.won), n: item.n, mean: pct(item.mean) }) +
          (item.holder ? ` · ${holder(item.holder)}` : "")
        );
    }
  };
  if (plan.length === 0) return <p className="px-3 py-4 text-sm text-[var(--text-tertiary)] sm:px-5">{t(known ? "scouting.planNone" : "scouting.planUnknown")}</p>;
  return (
    <ul className="divide-y divide-[var(--divider)]">
      {plan.map((item) => {
        const { icon: Icon, color } = PLAN_ICON[item.kind];
        const view = onShow && viewOf(item);
        const body = (
          <>
            <Icon className={cn("mt-0.5 h-5 w-5 shrink-0", color)} aria-hidden />
            <span className="min-w-0 flex-1">
              <span className="block break-words text-[15px] font-semibold leading-snug text-[var(--text-primary)]">{title(item)}</span>
              <span className="mt-0.5 block break-words text-[13px] text-[var(--text-secondary)]">
                {fact(item)}
                {"overall" in item && item.overall && item.kind !== "weak" && item.kind !== "ours" && ` · ${t("scouting.allMaps")}`}
              </span>
            </span>
          </>
        );
        const row = "flex w-full items-start gap-3 px-3 py-2.5 text-left sm:px-5";
        return (
          <li key={item.kind}>
            {view ? (
              <button type="button" onClick={() => onShow(view, item)} aria-pressed={item.kind === opened} className={cn(row, "transition-colors hover:bg-[var(--surface-2)]", item.kind === opened && "bg-[var(--accent-muted)]")}>
                {body}
                <MapIcon className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent-hover)]" role="img" aria-label={t("scouting.showOnMap")} />
              </button>
            ) : (
              <div className={row}>{body}</div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
