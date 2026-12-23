import { X } from "lucide-react";
import type { MessageKey, TFunction } from "@/lib/i18n/translate";
import { formatProfileValue, PROFILE_FIELDS, type ProfileKey } from "@/lib/roles/view";
import { roundAxis, type RoundMark } from "@/lib/roles/vs-pro";
import { cn } from "@/lib/utils/cn";

type Profile = Record<ProfileKey, number | null>;

/** Not seconds, so they stand under the axis; the rest of the profile is in the norms tab. */
const FACTS: ProfileKey[] = ["firstContact", "teamDistance"];

/** A shut panel: when your first fight comes. */
export function TimesSummary({ you, t }: { you: Profile; t: TFunction }) {
  if (you.contactTime == null) return null;
  return (
    <>
      <span className="truncate font-sans text-[13px] font-normal text-[var(--text-secondary)] max-sm:hidden">{t("roles.profile.contactTime")}</span>
      <span className="max-sm:hidden">{formatProfileValue(you.contactTime, "s")}</span>
    </>
  );
}

/** First fight and death on one axis, you above them; then first contact and the nearest teammate. A lane without enough matches says so. */
export function VsProTimes({ you, them, themLabel, lime, t }: { you: Profile; them: Profile; themLabel: string; lime: boolean; t: TFunction }) {
  const axis = roundAxis([you, them]);
  const tone = lime ? "text-[var(--accent-2)]" : "text-[var(--text-secondary)]";
  const facts = PROFILE_FIELDS.filter((f) => FACTS.includes(f.key) && (you[f.key] ?? them[f.key]) != null);
  return (
    <div data-testid="vs-pro-times">
      {axis && (
        <div className="space-y-1 px-3 pb-4 pt-2.5 sm:px-5">
          <p className="flex justify-end gap-4 text-xs text-[var(--text-secondary)]" aria-hidden>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-[var(--text-secondary)]" />
              {t("roles.profile.contactTime")}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <X className="h-3.5 w-3.5" strokeWidth={3} />
              {t("roles.profile.deathTime")}
            </span>
          </p>
          <div className="grid grid-cols-[minmax(3rem,max-content)_minmax(0,1fr)] items-end gap-x-3 gap-y-1">
            <Lane label={t("vsPro.you")} marks={axis.lanes[0]} tone="text-[var(--accent-hover)]" strong t={t} />
            <Lane label={themLabel} marks={axis.lanes[1]} tone={tone} t={t} />
          </div>
        </div>
      )}
      {!axis && <p className="px-3 py-4 text-sm text-[var(--text-secondary)] sm:px-5">{t("vsPro.times.none")}</p>}
      {facts.length > 0 && (
        <dl className={cn("grid grid-cols-2 divide-x divide-[var(--border)]", axis && "border-t border-[var(--border)]")}>
          {facts.map((f) => (
            <div key={f.key} className="flex min-w-0 flex-col justify-between gap-1 px-3 py-3 sm:px-5">
              <dt className="text-xs text-[var(--text-secondary)]">{t(`roles.profile.${f.key}` as MessageKey)}</dt>
              <dd className="flex flex-wrap items-baseline gap-x-2 font-mono tabular-nums [word-spacing:-0.35em]">
                <span className="text-xl font-semibold">{formatProfileValue(you[f.key], f.unit)}</span>
                {them[f.key] != null && <span className={cn("text-sm", tone)}>{formatProfileValue(them[f.key], f.unit)}</span>}
              </dd>
            </div>
          ))}
        </dl>
      )}
    </div>
  );
}

/** The earlier value ends at its mark and the later one starts there, so the two never collide. */
function Lane({ label, marks, tone, strong, t }: { label: string; marks: RoundMark[]; tone: string; strong?: boolean; t: TFunction }) {
  if (marks.length === 0) {
    return (
      <>
        <span className="max-w-24 truncate text-xs leading-none text-[var(--text-secondary)]" title={label}>{label}</span>
        <span className="flex h-7 items-end text-xs leading-none text-[var(--text-tertiary)]">{t("vsPro.times.few")}</span>
      </>
    );
  }
  return (
    <>
      <span className="max-w-24 truncate text-xs leading-none text-[var(--text-secondary)]" title={label}>{label}</span>
      <div className="relative h-11">
        <span className="absolute inset-x-0 bottom-[5px] h-0.5 rounded-full bg-[var(--surface-3)]" aria-hidden />
        <span className={cn("absolute bottom-[5px] left-0 h-0.5 rounded-full bg-current", tone)} style={{ width: `${marks.at(-1)?.at ?? 0}%` }} aria-hidden />
        {marks.map((m, i) => (
          <span key={m.key} className={cn("absolute bottom-0 top-0", tone)} style={{ left: `${m.at}%` }}>
            {m.key === "deathTime" ? (
              <X className="absolute bottom-[-2px] left-0 h-4 w-4 -translate-x-1/2" strokeWidth={3.5} aria-hidden />
            ) : (
              <span className="absolute bottom-0 left-0 h-3 w-3 -translate-x-1/2 rounded-full bg-current" aria-hidden />
            )}
            <span
              className={cn(
                "absolute bottom-4 whitespace-nowrap font-mono leading-none tabular-nums [word-spacing:-0.35em]",
                i === 0 && marks.length > 1 ? "right-0 -mr-1.5" : "left-0 -ml-1.5",
                strong ? "text-xl font-semibold leading-none text-[var(--text-primary)]" : "text-sm"
              )}
            >
              <span className="sr-only">{t(`roles.profile.${m.key}` as MessageKey)} </span>
              {formatProfileValue(m.seconds, "s")}
            </span>
          </span>
        ))}
      </div>
    </>
  );
}
