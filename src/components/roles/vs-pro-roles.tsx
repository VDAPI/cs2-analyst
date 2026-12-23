import { ChevronDown } from "lucide-react";
import type { TFunction } from "@/lib/i18n/translate";
import { isRolePool, medianByMetric, rolePool, type NormContext, type NormTable } from "@/lib/norms/norms";
import { formatNormValue } from "@/lib/norms/view";
import type { RoleSample } from "@/lib/roles/persist";
import { ROLES, type Role } from "@/lib/roles/roles";
import { ROLE_METRICS, roleCounts, roleDescKey, roleKey, roleTipKeys } from "@/lib/roles/view";
import { MIN_VS_MATCHES, levelScore, vsNorm, vsRow, withoutVerdicts, type VsRow } from "@/lib/roles/vs-pro";
import { cn } from "@/lib/utils/cn";
import { RoleBadge } from "./role-card";
import { shortMetricLabel } from "./vs-pro-labels";
import { MonoNumbers } from "./vs-pro-mono";
import { VERDICT_TONE } from "./vs-pro-norms";

const SUMMARY =
  "flex min-h-12 cursor-pointer list-none items-center gap-3 px-3 py-2.5 text-sm text-[var(--text-secondary)] hover:text-[var(--text-primary)] focus-visible:shadow-[inset_0_0_0_2px_var(--accent)] focus-visible:outline-none sm:px-5 [&::-webkit-details-marker]:hidden";

/**
 * The roles the player played, most common first and the first one open: their
 * numbers from those matches against pros of the role. The other roles wait
 * behind one line. Always against pros, so the screen's comparison doesn't matter.
 */
export function VsProRoles({ rows, table, where, thin, t }: { rows: RoleSample[]; table: NormTable; where: NormContext; /** The header says "small sample": no verdicts. */ thin: boolean; t: TFunction }) {
  const seen = roleCounts(rows.map((r) => r.role));
  const rest = ROLES.filter((role) => !seen.some((s) => s.role === role));
  const others = rest.map((role) => <OtherRole key={role} role={role} t={t} />);

  if (seen.length === 0) return <ul className="divide-y divide-[var(--border)]">{others}</ul>;
  return (
    <ul className="divide-y divide-[var(--border)]" data-testid="vs-pro-roles">
      {seen.map(({ role, n }, i) => (
        <li key={role}>
          <details open={i === 0} className="group/role">
            <summary className={SUMMARY}>
              <Chevron className="group-open/role:rotate-0" />
              <RoleBadge role={role} t={t} />
              <span className="whitespace-nowrap">
                <MonoNumbers text={t(rows.length === 1 ? "vsPro.roles.playedOne" : "vsPro.roles.played", { n, of: rows.length })} />
              </span>
            </summary>
            <div className="grid gap-x-10 gap-y-4 pb-5 pl-3 pr-3 sm:pl-[3.25rem] sm:pr-5 @[56rem]/studio:grid-cols-2">
              <RoleNumbers role={role} rows={rows.filter((r) => r.role === role)} table={table} where={where} thin={thin} t={t} />
              <div className="min-w-0 space-y-2.5 text-[13px]">
                <p className="text-[var(--text-secondary)]">{t(roleDescKey(role))}</p>
                <Tips role={role} t={t} />
              </div>
            </div>
          </details>
        </li>
      ))}
      {rest.length > 0 && (
        <li>
          <details className="group/rest">
            <summary className={SUMMARY}>
              <Chevron className="group-open/rest:rotate-0" />
              <span>
                {t("vsPro.roles.others")} <span className="font-mono text-[var(--text-tertiary)]">{rest.length}</span>
              </span>
            </summary>
            <ul className="divide-y divide-[var(--divider)] border-t border-[var(--divider)] sm:pl-7">{others}</ul>
          </details>
        </li>
      )}
    </ul>
  );
}

/** The role's metrics: yours in matches with this role, and the pros' median (of the role once it has enough samples). */
function RoleNumbers({ role, rows, table, where, thin, t }: { role: Role; rows: RoleSample[]; table: NormTable; where: NormContext; thin: boolean; t: TFunction }) {
  const you = medianByMetric(rows.map((r) => r.metrics));
  const judged = ROLE_METRICS[role]
    .map((m) => vsRow(m, you, vsNorm(table, [rolePool(role), "pro"], m.metric, { ...where, situation: m.situation })))
    .filter((r): r is VsRow => r != null);
  const all = withoutVerdicts(judged, thin || levelScore(judged) == null);
  // A row without a number on either side says nothing; they stay only to fill a table that has some.
  const known = all.filter((r) => r.them != null || (r.you != null && r.matches >= MIN_VS_MATCHES));
  const lines = known.length >= 3 || known.length === 0 ? known : all;
  const ofRole = lines.some((r) => r.norm && isRolePool(r.norm.pool));
  const wide = (r: VsRow) => ofRole && r.norm != null && !isRolePool(r.norm.pool);
  const few = rows.length < MIN_VS_MATCHES;
  const num = "whitespace-nowrap py-2 pl-3 text-right font-mono [word-spacing:-0.35em]";
  return (
    <div className="min-w-0">
      {lines.length > 0 && (
        <table className="w-full border-collapse text-[13px]" aria-label={t(roleKey(role))}>
          <thead className="text-xs text-[var(--text-secondary)]">
            <tr>
              <th scope="col" className="text-left font-normal">
                <span className="sr-only">{t("norms.colMetric")}</span>
              </th>
              {!few && <th scope="col" className="w-16 pb-1 pl-3 text-right font-normal">{t("vsPro.you")}</th>}
              <th scope="col" className="w-24 pb-1 pl-3 text-right font-normal">
                {ofRole ? t("vsPro.proRole", { role: t(roleKey(role)) }) : t("vsPro.pro")}
              </th>
            </tr>
          </thead>
          <tbody>
            {lines.map((r) => (
              <tr key={r.key} className="border-t border-[var(--divider)]">
                <th scope="row" className="py-2 text-left font-normal text-[var(--text-primary)]">{shortMetricLabel(t, r.metric, r.situation)}</th>
                {!few && (
                  <td className={cn(num, r.matches < MIN_VS_MATCHES ? "text-[var(--text-tertiary)]" : r.verdict ? VERDICT_TONE[r.verdict] : "text-[var(--text-primary)]")}>
                    {formatNormValue(r.matches < MIN_VS_MATCHES ? null : r.you, r.unit)}
                  </td>
                )}
                <td className={cn(num, r.them == null ? "text-[var(--text-tertiary)]" : "text-[var(--accent-2)]")}>
                  <span className="relative">
                    {formatNormValue(r.them, r.unit)}
                    {wide(r) && <span className="absolute left-full text-[var(--text-tertiary)]">*</span>}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {(few || lines.length === 0) && (
        <p className="mt-1.5 text-[13px] text-[var(--text-secondary)]">
          {few ? <MonoNumbers text={t("vsPro.few", { n: rows.length, min: MIN_VS_MATCHES })} /> : t("vsPro.diffs.noNorm")}
        </p>
      )}
      {lines.some(wide) && <p className="mt-1.5 text-xs text-[var(--text-tertiary)]">* {t("vsPro.diffs.widePool")}</p>}
    </div>
  );
}

/** A role the player doesn't play: what it is, tips on demand. */
function OtherRole({ role, t }: { role: Role; t: TFunction }) {
  return (
    <li>
      <details className="group/role">
        <summary className={SUMMARY}>
          <Chevron className="group-open/role:rotate-0" />
          <span className="w-20 shrink-0">
            <RoleBadge role={role} t={t} />
          </span>
          <span className="min-w-0 text-[13px]">{t(roleDescKey(role))}</span>
        </summary>
        <div className="pb-4 pl-10 pr-3 text-[13px] sm:pl-[3.25rem] sm:pr-5">
          <Tips role={role} t={t} />
        </div>
      </details>
    </li>
  );
}

function Tips({ role, t }: { role: Role; t: TFunction }) {
  return (
    <ul className="list-disc space-y-1 pl-4 text-[var(--text-primary)] marker:text-[var(--text-tertiary)]">
      {roleTipKeys(role).map((k) => (
        <li key={k}>{t(k)}</li>
      ))}
    </ul>
  );
}

function Chevron({ className }: { className: string }) {
  return <ChevronDown className={cn("h-4 w-4 shrink-0 -rotate-90 transition-transform duration-150", className)} aria-hidden />;
}
