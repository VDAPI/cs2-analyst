import { Panel } from "@/components/studio";
import type { SideNumbers, SideRole, SideRow } from "@/lib/findings/player-portrait";
import type { MessageKey, TFunction } from "@/lib/i18n/translate";
import type { Role } from "@/lib/roles/roles";
import { roleKey } from "@/lib/roles/view";
import { cn } from "@/lib/utils/cn";
import type { Num } from "./num";

type Sides<T> = { CT: T; T: T };

const LABEL: Record<SideRow["key"], MessageKey | null> = {
  won: "raport.gracz.roundsWon",
  kd: null,
  adr: null,
  costly: "raport.gracz.costlyRounds",
};

/** "Anchor", "Entry / support" */
export const roleNames = (role: SideRole<Role> | null, t: TFunction) => {
  const text = role?.roles.map((r) => t(roleKey(r))).join(" / ") ?? "";
  return text.charAt(0).toUpperCase() + text.slice(1);
};

/** The player on both sides, back to back: every bar grows from the middle, so the longer half is the stronger side; mistakes are counted, on a scale that doesn't change. */
export function SidesPanel({ rows, numbers, roles, t, num }: { rows: SideRow[]; numbers: Sides<SideNumbers>; roles: Sides<SideRole<Role> | null>; t: TFunction; num: Num }) {
  const text = (key: SideRow["key"], v: number | null, s?: SideNumbers) =>
    v == null ? "–" : key === "won" ? `${num(v * 100)}%` : key === "adr" ? num(v) : key === "costly" && s ? `${s.costly}/${s.judged}` : num(v, 2);
  const sample = (key: SideRow["key"], s: SideNumbers) =>
    key === "won" ? `${s.won}/${s.rounds}` : key === "kd" ? `${s.kills}/${s.deaths}` : null;
  const head = (side: "CT" | "T") => {
    const role = roles[side];
    return (
      <div className={cn("min-w-0", side === "T" && "text-right")}>
        <p className={cn("flex items-baseline gap-2 font-mono text-[13px]", side === "T" && "flex-row-reverse")}>
          <b style={{ color: side === "CT" ? "var(--ct-blue)" : "var(--t-gold)" }}>{side}</b>
          {role && role.of > 1 && (
            <span className="text-xs tabular-nums text-[var(--text-tertiary)]">{t("raport.gracz.roleIn", { n: role.matches, of: role.of })}</span>
          )}
        </p>
        <p className="font-display text-[19px] font-bold leading-tight sm:text-[22px]">{roleNames(role, t) || side}</p>
      </div>
    );
  };
  const won = rows.find((r) => r.key === "won")!;
  return (
    <Panel id="gracz.strony" title={t("raport.gracz.sides")} summary={`CT ${text("won", won.ct)} · T ${text("won", won.t)}`} bodyClassName="px-3 pb-2.5 pt-2 sm:px-5">
      <div className="grid grid-cols-2 gap-4 pb-0.5">
        {head("CT")}
        {head("T")}
      </div>
      <dl className="flex grow flex-col justify-around">
        {rows.map((r) => {
          const mistake = r.key === "costly";
          const half = (side: "CT" | "T", v: number | null, other: number | null, bar: number) => {
            // 90.2 against 89.8 reads as "90" twice: neither is behind.
            const behind = !mistake && v != null && other != null && v < other && text(r.key, v) !== text(r.key, other);
            const small = sample(r.key, numbers[side]);
            return {
              value: (
                <dd className={cn("flex items-baseline gap-1.5 font-mono text-[17px] font-semibold tabular-nums", side === "T" && "flex-row-reverse", behind && "text-[var(--text-secondary)]")}>
                  {text(r.key, v, numbers[side])}
                  {small && <span className="text-xs font-normal text-[var(--text-tertiary)]">{small}</span>}
                </dd>
              ),
              bar: (
                <span className={cn("flex h-2 min-w-0", side === "CT" && "justify-end")}>
                  <i
                    className={cn("h-full", side === "CT" ? "rounded-l-full" : "rounded-r-full", behind && "opacity-45")}
                    style={{ width: `${bar * 100}%`, background: mistake ? "var(--mistake)" : side === "CT" ? "var(--ct-blue)" : "var(--t-gold)" }}
                  />
                </span>
              ),
            };
          };
          const [a, b] = [half("CT", r.ct, r.t, r.bars[0]), half("T", r.t, r.ct, r.bars[1])];
          return (
            <div key={r.key} className="grid grid-cols-[1fr_auto_1fr] items-baseline gap-x-2 py-px">
              {a.value}
              <dt className="text-[13px] text-[var(--text-secondary)]">{LABEL[r.key] ? t(LABEL[r.key]!) : r.key === "kd" ? "K/D" : "ADR"}</dt>
              {b.value}
              {(r.bars[0] > 0 || r.bars[1] > 0) && (
                <div aria-hidden className="col-span-3 mt-0.5 grid grid-cols-2 gap-[3px]">
                  {a.bar}
                  {b.bar}
                </div>
              )}
            </div>
          );
        })}
      </dl>
    </Panel>
  );
}
