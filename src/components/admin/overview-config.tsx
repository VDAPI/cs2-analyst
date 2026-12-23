import { Check, ChevronRight, Minus, X } from "lucide-react";
import { Card } from "@/components/ui";
import type { ServerConfig, Setting } from "@/lib/admin/server-config";
import { getT } from "@/lib/i18n/server";
import type { MessageKey } from "@/lib/i18n/translate";
import { cn } from "@/lib/utils/cn";

const GRID = "grid grid-cols-2 gap-x-3 gap-y-2 md:grid-cols-3 md:gap-y-2.5 xl:grid-cols-5";

const SUMMARY =
  "flex min-h-11 cursor-pointer list-none items-center gap-2 rounded focus-visible:outline-none focus-visible:shadow-[0_0_0_3px_var(--accent-glow)] [&::-webkit-details-marker]:hidden";

/** Present or not, never a value: required settings, then the optional ones. */
export async function OverviewConfig({ config }: { config: ServerConfig }) {
  const { t } = await getT();
  const label = (key: string) =>
    key === "storage"
      ? t(config.storage === "r2" ? "admin.config.storageR2" : "admin.config.storageDisk")
      : t(`admin.config.${key}` as MessageKey);

  const Item = ({ s, required, className }: { s: Setting<string>; required?: boolean; className?: string }) => (
    <li className={cn("flex min-w-0 items-center gap-2", !s.on && !required && "text-[var(--text-tertiary)]", className)}>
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

  const on = config.optional.filter((s) => s.on);
  const off = [...config.required, ...config.optional].filter((s) => !s.on);
  const row = "grid gap-1.5 border-t border-[var(--divider)] py-2.5 md:grid-cols-[100px_minmax(0,1fr)] md:gap-0";
  const head = "text-[13px] leading-[21px] text-[var(--text-tertiary)]";

  return (
    <Card className="text-sm lg:col-span-2">
      <h2 className="mb-3 font-display text-lg font-semibold text-[var(--text-primary)]">{t("admin.config.title")}</h2>
      <div className={row}>
        <p className={head}>{t("admin.config.required")}</p>
        <ul className={GRID}>
          {config.required.map((s) => (
            <Item key={s.key} s={s} required />
          ))}
        </ul>
      </div>
      <div className={cn(row, off.length === 0 && "pb-0")}>
        <p className={head}>{t("admin.config.optional")}</p>
        <div>
          {/* On a phone the working ones fold into one line. */}
          {on.length > 0 && (
            <details className="group md:hidden">
              <summary className={SUMMARY}>
                <Check className="h-4 w-4 text-[var(--good)]" aria-hidden />
                {t("admin.config.enabledCount", { n: on.length })}
                <span className="ml-auto inline-flex items-center gap-1 text-[13px] font-semibold text-[var(--accent-hover)]">
                  {t("admin.config.show")}
                  <ChevronRight className="h-3.5 w-3.5 transition-transform group-open:rotate-90" aria-hidden />
                </span>
              </summary>
              <ul className={cn(GRID, "pb-2")}>
                {on.map((s) => (
                  <Item key={s.key} s={s} />
                ))}
              </ul>
            </details>
          )}
          <ul className={GRID}>
            {[...on, ...config.optional.filter((s) => !s.on)].map((s) => (
              <Item key={s.key} s={s} className={s.on ? "max-md:hidden" : undefined} />
            ))}
          </ul>
        </div>
      </div>
      {off.length > 0 && (
        <details className="group border-t border-[var(--divider)]">
          <summary className={cn(SUMMARY, "-mb-3 text-[13px] text-[var(--accent-hover)]")}>
            <ChevronRight className="h-3.5 w-3.5 transition-transform group-open:rotate-90" aria-hidden />
            {t("admin.config.howTo")}
          </summary>
          <div className="space-y-2 pt-3 text-[13px] text-[var(--text-tertiary)]">
            <dl className="grid gap-x-4 gap-y-1 md:grid-cols-[180px_minmax(0,1fr)]">
              {off.map((s) => (
                <div key={s.key} className="contents">
                  <dt className="max-md:mt-1.5 text-[var(--text-secondary)]">{label(s.key)}</dt>
                  <dd className="break-all font-mono text-xs leading-5">{s.env.join(", ")}</dd>
                </div>
              ))}
            </dl>
            <p>{t("admin.config.howToNote")}</p>
          </div>
        </details>
      )}
    </Card>
  );
}
