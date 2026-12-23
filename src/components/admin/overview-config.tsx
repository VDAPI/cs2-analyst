import { Check, ChevronRight, Minus, X } from "lucide-react";
import type { ServerConfig, Setting } from "@/lib/admin/server-config";
import { getT } from "@/lib/i18n/server";
import type { MessageKey, TFunction } from "@/lib/i18n/translate";
import { cn } from "@/lib/utils/cn";

const GRID = "grid grid-cols-2 gap-x-3 gap-y-1.5 sm:grid-cols-3";
const HEAD = "mb-1.5 text-[13px] text-[var(--text-tertiary)]";

/** What the shut panel shows: "required 5/5 · optional 0/9", red when something required is missing. */
export function configSummary(config: ServerConfig, t: TFunction) {
  const count = (list: Setting<string>[]) => `${list.filter((s) => s.on).length}/${list.length}`;
  const required = count(config.required);
  const optional = count(config.optional);
  const tone = config.required.every((s) => s.on) ? undefined : "text-[var(--mistake)]";
  const word = "font-sans font-normal text-[var(--text-secondary)]";
  return {
    summary: (
      <span className="text-[13px] sm:text-sm">
        <span className={word}>{t("admin.config.requiredCount")}</span> <span className={tone}>{required}</span>
        <span className={word}> · {t("admin.config.optionalCount")}</span> {optional}
      </span>
    ),
    stripSummary: <span className={tone}>{required}</span>,
  };
}

/** Present or not, never a value: required settings, then the optional ones. */
export async function OverviewConfig({ config }: { config: ServerConfig }) {
  const { t } = await getT();
  const label = (key: string) =>
    key === "storage"
      ? t(config.storage === "r2" ? "admin.config.storageR2" : "admin.config.storageDisk")
      : t(`admin.config.${key}` as MessageKey);

  const item = (s: Setting<string>, required?: boolean) => (
    <li key={s.key} className={cn("flex min-w-0 items-center gap-2", !s.on && !required && "text-[var(--text-tertiary)]")}>
      {s.on ? (
        <Check className="h-4 w-4 shrink-0 text-[var(--good)]" aria-hidden />
      ) : required ? (
        <X className="h-4 w-4 shrink-0 text-[var(--mistake)]" aria-hidden />
      ) : (
        <Minus className="h-4 w-4 shrink-0" aria-hidden />
      )}
      <span className="min-w-0">
        {label(s.key)}
        {!s.on &&
          (required ? (
            <b className="text-[13px] font-semibold text-[var(--mistake)]">
              {" "}
              {t(s.key === "redis" ? "admin.config.broken" : "admin.config.missing")}
            </b>
          ) : (
            <span className="sr-only"> {t("admin.config.off")}</span>
          ))}
      </span>
    </li>
  );

  const off = [...config.required, ...config.optional].filter((s) => !s.on);

  return (
    <div className="px-3 pt-3 text-sm sm:px-5">
      <p className={HEAD}>{t("admin.config.required")}</p>
      <ul className={GRID}>{config.required.map((s) => item(s, true))}</ul>
      <p className={cn(HEAD, "mt-3")}>{t("admin.config.optional")}</p>
      <ul className={cn(GRID, off.length === 0 && "pb-3")}>
        {[...config.optional.filter((s) => s.on), ...config.optional.filter((s) => !s.on)].map((s) => item(s))}
      </ul>
      {off.length > 0 && (
        <details className="group mt-1">
          <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 rounded text-[13px] text-[var(--accent-hover)] focus-visible:shadow-[0_0_0_3px_var(--accent-glow)] focus-visible:outline-none [&::-webkit-details-marker]:hidden">
            <ChevronRight className="h-3.5 w-3.5 transition-transform group-open:rotate-90" aria-hidden />
            {t("admin.config.howTo")}
          </summary>
          <div className="space-y-2 pb-3 text-[13px] text-[var(--text-tertiary)]">
            <dl className="grid gap-x-4 gap-y-1 md:grid-cols-[150px_minmax(0,1fr)]">
              {off.map((s) => (
                <div key={s.key} className="contents">
                  <dt className="text-[var(--text-secondary)] max-md:mt-1.5">{label(s.key)}</dt>
                  <dd className="break-all font-mono text-xs leading-5">{s.env.join(", ")}</dd>
                </div>
              ))}
            </dl>
            <p>{t("admin.config.howToNote")}</p>
          </div>
        </details>
      )}
    </div>
  );
}
