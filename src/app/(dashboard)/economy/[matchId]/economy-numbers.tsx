"use client";

import { InfoPopover } from "@/components/ui";
import { useLocale, useT } from "@/lib/i18n/client";
import type { EconomyRound, economyTotals } from "@/lib/match/economy";
import { shortMoney } from "./money";

/** Every per-round number in one table: buy, gear, cash, both together and buy sync. */
export function EconomyNumbers({ rounds, names, totals }: { rounds: EconomyRound[]; names: [string, string]; totals: ReturnType<typeof economyTotals> }) {
  const t = useT();
  const locale = useLocale();
  const money = (v: number) => shortMoney(v, locale);
  const stats: Array<[label: string, value: string, info?: string]> = [
    [t("raport.ekonomia.avgGear", { side: "CT" }), money(totals.ct)],
    [t("raport.ekonomia.avgGear", { side: "T" }), money(totals.t)],
    [t("raport.ekonomia.bothFull"), String(totals.bothFull)],
    [t("raport.ekonomia.upsets"), `${totals.upsetsUs}:${totals.upsetsThem}`, t("raport.ekonomia.upsetsInfo", { we: names[0], they: names[1] })],
  ];
  const columns = ["type", "gear", "left", "total", "syncCol"] as const;
  return (
    <div className="pb-4">
      <dl className="grid grid-cols-2 gap-x-6 gap-y-3 pb-4 lg:grid-cols-4">
        {stats.map(([label, value, info]) => (
          <div key={label}>
            <dt className="flex min-h-6 items-center gap-2 text-[13px] text-[var(--text-secondary)]">
              {label}
              {info && <InfoPopover label={t("raport.wspolne.info")}>{info}</InfoPopover>}
            </dt>
            <dd className="font-mono text-xl font-semibold tabular-nums text-[var(--text-primary)]">{value}</dd>
          </div>
        ))}
      </dl>
      <div className="table-scroll">
        <table className="data-table">
          <thead>
            <tr>
              <th scope="col">{t("raport.ekonomia.round")}</th>
              {names.flatMap((name, i) =>
                columns.map((c) => (
                  <th key={`${i}-${c}`} scope="col" className="whitespace-nowrap text-right">
                    {c === "type" ? `${name}: ` : ""}
                    {t(`raport.ekonomia.${c}`)}
                  </th>
                ))
              )}
            </tr>
          </thead>
          <tbody>
            {rounds.map((r) => (
              <tr key={r.number}>
                <td className="font-mono">{r.number}</td>
                {[r.us, r.them].flatMap((team, i) =>
                  (team
                    ? [t(`raport.ekonomia.buy.${team.buy}`), money(team.gear), money(team.left), money(team.gear + team.left), team.sync == null ? "" : `${team.sync}%`]
                    : ["", "", "", "", ""]
                  ).map((value, j) => (
                    <td key={`${i}-${j}`} className={j === 0 ? "text-right" : "text-right font-mono tabular-nums"}>
                      {value}
                    </td>
                  ))
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
