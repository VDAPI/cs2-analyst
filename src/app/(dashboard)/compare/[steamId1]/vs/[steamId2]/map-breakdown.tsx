import { MapThumb } from "@/components/match";
import type { Locale } from "@/lib/i18n/config";
import type { TFunction } from "@/lib/i18n/translate";
import { mapDisplayName } from "@/lib/utils/mapNames";
import { fmtNumber } from "../../../compare-ui";
import type { PlayerRow } from "../../../load";
import { PLAYER_COLORS } from "../../../player-colors";
import { averages } from "./averages";

/** Every map either of them played: the first player's number over the second's. */
export function MapBreakdown({ a, b, names, t, locale }: {
  a: PlayerRow[];
  b: PlayerRow[];
  names: [string, string];
  t: TFunction;
  locale: Locale;
}) {
  const played = (rows: PlayerRow[], map: string) => rows.filter((r) => r.match.map === map);
  const maps = [...new Set([...a, ...b].map((r) => r.match.map))]
    .map((map) => ({ map, a: played(a, map), b: played(b, map) }))
    .sort((x, y) => y.a.length + y.b.length - (x.a.length + x.b.length));
  const cells = (rows: PlayerRow[]) => {
    if (rows.length === 0) return ["0", "–", "–", "–"];
    const s = averages(rows);
    return [String(rows.length), fmtNumber(locale, s.rating, 2), fmtNumber(locale, s.kd, 2), fmtNumber(locale, s.adr, 0)];
  };
  const heads = (["matchesCol", "rating", "kd", "adr"] as const).map((k) => t(`raport.porownanie.${k}`));

  return (
    <table className="w-full text-sm">
      <thead>
        <tr className="text-xs text-[var(--text-tertiary)]">
          <th className="py-2 text-left font-semibold">
            <span className="block max-w-28 truncate" style={{ color: PLAYER_COLORS.p1 }}>{names[0]}</span>
            <span className="block max-w-28 truncate" style={{ color: PLAYER_COLORS.p2 }}>{names[1]}</span>
          </th>
          {heads.map((h) => (
            <th key={h} className="py-2 text-right align-bottom font-normal">{h}</th>
          ))}
        </tr>
      </thead>
      <tbody>
        {maps.map((m) => {
          const [first, second] = [cells(m.a), cells(m.b)];
          return (
            <tr key={m.map} className="border-t border-[var(--divider)]">
              <th scope="row" className="py-2 text-left font-medium text-[var(--text-primary)]">
                <span className="flex items-center gap-2.5">
                  <MapThumb map={m.map} size="sm" className="max-sm:hidden" />
                  {mapDisplayName(m.map)}
                </span>
              </th>
              {heads.map((h, i) => (
                <td key={h} className="py-2 text-right font-mono leading-6 tabular-nums">
                  <span className="block" style={{ color: PLAYER_COLORS.p1 }}>{first[i]}</span>
                  <span className="block" style={{ color: PLAYER_COLORS.p2 }}>{second[i]}</span>
                </td>
              ))}
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
