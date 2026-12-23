import Link from "next/link";
import { MapThumb } from "@/components/match";
import { ReplayLink } from "@/components/studio";
import { pctText } from "@/components/team/labels";
import { Badge } from "@/components/ui";
import type { MessageKey, TFunction } from "@/lib/i18n/translate";
import type { AntiStratReport, PlaceShare, RivalPlayer } from "@/lib/team/antistrat";
import { reportLanes } from "@/lib/team/breakdown-text";
import { shortPlace } from "@/lib/team/map-lanes";
import { formatDate } from "@/lib/utils/formatters";
import { mapDisplayName } from "@/lib/utils/mapNames";

const ROLE_KEY: Record<RivalPlayer["roles"][number], MessageKey> = {
  awp: "antistrat.roleAwp",
  entry: "antistrat.roleEntry",
  lurk: "antistrat.roleLurk",
  anchor: "antistrat.roleAnchor",
};

/** The rival's players on this map: form, usual spots, roles. */
export function RivalPlayers({ t, report }: { t: TFunction; report: AntiStratReport }) {
  const lanes = reportLanes(report);
  const spot = (s: PlaceShare | null) => (s ? `${shortPlace(lanes, s.place)} ${pctText(s.rounds, s.of)}` : "—");
  return (
    <div className="table-scroll">
      <table className="data-table">
        <thead>
          <tr>
            <th>{t("team.colPlayer")}</th>
            <th>{t("antistrat.colRole")}</th>
            <th>{t("antistrat.colCtSpot")}</th>
            <th>{t("antistrat.colTSpot")}</th>
            <th>Rating</th>
            <th>ADR</th>
            <th>K/D</th>
            <th>{t("team.colOpenings")}</th>
            <th>AWP</th>
            <th>{t("team.colMatches")}</th>
          </tr>
        </thead>
        <tbody>
          {report.players.map((p) => (
            <tr key={p.steamId}>
              <td className="font-medium">{p.name}</td>
              <td>
                <span className="flex gap-1">
                  {p.roles.map((r) => (
                    <Badge key={r} variant="neutral">
                      {t(ROLE_KEY[r])}
                    </Badge>
                  ))}
                </span>
              </td>
              <td className="whitespace-nowrap">{spot(p.ctSpot)}</td>
              <td className="whitespace-nowrap">{spot(p.tSpot)}</td>
              <td className="font-mono">{p.rating.toFixed(2)}</td>
              <td className="font-mono">{p.adr.toFixed(1)}</td>
              <td className="font-mono">
                {p.kills}/{p.deaths}
              </td>
              <td className="font-mono">
                {p.firstKills}–{p.firstDeaths}
              </td>
              <td className="font-mono">{p.awpKills}</td>
              <td className="font-mono">{p.matches}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** The demos behind the sheet, newest first. */
export function RivalDemoList({ t, matches }: { t: TFunction; matches: AntiStratReport["matches"] }) {
  return (
    <ul className="divide-y divide-[var(--border)]">
      {matches.map((m) => (
        <li key={m.matchId} className="flex min-h-12 items-center gap-3 px-3 py-1 sm:px-5">
          <MapThumb map={m.map} size="sm" />
          <span className="hidden text-sm sm:inline">{mapDisplayName(m.map)}</span>
          <span className="font-mono text-sm font-semibold tabular-nums">
            {m.rivalScore}:{m.oppScore}
          </span>
          <span className="font-mono text-[13px] text-[var(--text-secondary)]">{formatDate(m.date)}</span>
          <Link
            href={`/matches/${m.matchId}/team`}
            className="ml-auto inline-flex min-h-11 items-center rounded text-right text-sm text-[var(--text-secondary)] hover:text-[var(--text-primary)] focus-visible:shadow-[0_0_0_3px_var(--accent-glow)] focus-visible:outline-none"
          >
            {t("teamRival.roundByRound")}
          </Link>
          <ReplayLink target={{ matchId: m.matchId, round: 1 }} size="icon" />
        </li>
      ))}
    </ul>
  );
}
