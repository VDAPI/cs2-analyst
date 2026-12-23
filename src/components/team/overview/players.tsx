import type { TFunction } from "@/lib/i18n/translate";
import type { TeamPlayerSummary } from "@/lib/team/stats";
import { shareText } from "./share";

/** The lineup's form over the overview's matches, best rating first. */
export function PlayersTable({ t, players }: { t: TFunction; players: TeamPlayerSummary[] }) {
  return (
    <div className="table-scroll">
      <table className="data-table">
        <thead>
          <tr>
            <th>{t("team.colPlayer")}</th>
            <th>{t("team.colMatches")}</th>
            <th>Rating</th>
            <th>ADR</th>
            <th>K/D</th>
            <th>{t("team.colOpenings")}</th>
            <th>{t("team.colClutches")}</th>
            <th>{t("team.colTraded")}</th>
          </tr>
        </thead>
        <tbody>
          {players.map((p) => (
            <tr key={p.steamId}>
              <td className="font-medium">{p.name}</td>
              <td className="font-mono">{p.matches}</td>
              <td className="font-mono font-semibold">{p.rating.toFixed(2)}</td>
              <td className="font-mono">{p.adr.toFixed(1)}</td>
              <td className="font-mono">
                {p.kills}/{p.deaths}
              </td>
              <td className="font-mono">
                {p.firstKills}–{p.firstDeaths}
              </td>
              <td className="font-mono">
                {p.clutchWins}/{p.clutchAttempts}
              </td>
              <td className="font-mono">{shareText(p.deathsTraded)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
