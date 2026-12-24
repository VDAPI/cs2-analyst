"use client";

import { useEffect, useState } from "react";
import { Loader2, Plus } from "lucide-react";
import { Button, Input } from "@/components/ui";
import { SIDE_VAR } from "@/components/studio/tones";
import { BOARD_NAME_MAX, type BoardSide } from "@/lib/team/board";
import type { BoardSources, SourceMatch } from "@/lib/team/board-sources";
import { ACTIVE_DUTY_MAPS, mapThumbUrl } from "@/lib/utils/maps";
import { mapDisplayName } from "@/lib/utils/mapNames";
import { formatShortDate } from "@/lib/utils/formatters";
import { useT } from "@/lib/i18n/client";
import type { MessageKey } from "@/lib/i18n/translate";
import { cn } from "@/lib/utils/cn";
import { Dialog } from "./dialog";
import { useCreateBoard } from "./use-create-board";

type Start = "empty" | "rival" | "round";
const STARTS: Array<[Start, MessageKey]> = [
  ["round", "teamTactics.startRound"],
  ["rival", "teamTactics.startRival"],
  ["empty", "teamTactics.startEmpty"],
];
const SIDES: BoardSide[] = ["T", "CT"];

/** "Nowa taktyka": the second click, a played round or a map's T or CT, already makes it. Opens on the rounds when there are any. */
export function NewTactic({ teamId, maps, played }: { teamId: string; maps: string[]; played: boolean }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="cta" onClick={() => setOpen(true)} className="pointer-coarse:h-11">
        <Plus className="h-4 w-4" aria-hidden />
        {t("teamTactics.new")}
      </Button>
      {open && <NewTacticDialog teamId={teamId} maps={maps} played={played} onClose={() => setOpen(false)} />}
    </>
  );
}

function NewTacticDialog({ teamId, maps, played, onClose }: { teamId: string; maps: string[]; played: boolean; onClose: () => void }) {
  const t = useT();
  const { create, busy } = useCreateBoard(teamId);
  const [start, setStart] = useState<Start>(played ? "round" : "empty");
  const [name, setName] = useState("");
  const [sources, setSources] = useState<BoardSources | null | "failed">(null);
  const [rivalId, setRivalId] = useState<string | null>(null);
  /** Whose rounds: ours (null) or a rival's, read when asked for. */
  const [whose, setWhose] = useState<string | null>(null);
  const [theirs, setTheirs] = useState<Record<string, SourceMatch[] | "failed">>({});

  // Read while the dialog is open, so the other two tabs are there at once.
  useEffect(() => {
    let gone = false;
    fetch(`/api/teams/${teamId}/boards/sources`)
      .then((r) => (r.ok ? (r.json() as Promise<BoardSources>) : Promise.reject(new Error(String(r.status)))))
      .then((s) => !gone && setSources(s))
      .catch(() => !gone && setSources("failed"));
    return () => {
      gone = true;
    };
  }, [teamId]);

  const pickWhose = (id: string | null) => {
    setWhose(id);
    if (!id || Array.isArray(theirs[id])) return;
    fetch(`/api/teams/${teamId}/boards/sources?rival=${encodeURIComponent(id)}`)
      .then((r) => (r.ok ? (r.json() as Promise<{ matches: SourceMatch[] }>) : Promise.reject(new Error(String(r.status)))))
      .then(({ matches }) => setTheirs((had) => ({ ...had, [id]: matches })))
      .catch(() => setTheirs((had) => ({ ...had, [id]: "failed" })));
  };

  const make = (body: Record<string, unknown>) => void create({ ...body, ...(name.trim() ? { name: name.trim() } : {}) });
  const extra = maps.filter((m) => !ACTIVE_DUTY_MAPS.includes(m));
  const loaded = sources && sources !== "failed" ? sources : null;
  const rival = loaded?.rivals.find((r) => r.id === rivalId) ?? loaded?.rivals[0];
  // A team without matches of its own still has the rivals' rounds.
  const matches = whose ? theirs[whose] : loaded?.matches;

  return (
    <Dialog title={t("teamTactics.new")} onClose={onClose} wide>
      <div className={cn("grid gap-4 p-4 sm:p-5", busy && "pointer-events-none opacity-50")} aria-busy={busy}>
        <div role="tablist" aria-label={t("teamTactics.startFrom")} className="grid grid-cols-3 border-b border-[var(--border)]">
          {STARTS.map(([key, label]) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={start === key}
              onClick={() => setStart(key)}
              className={cn(
                "min-h-11 border-b-2 px-1 text-sm font-semibold leading-tight focus-visible:shadow-[inset_0_0_0_2px_var(--accent-glow)] focus-visible:outline-none",
                start === key ? "border-[var(--accent)] text-[var(--text-primary)]" : "border-transparent text-[var(--text-tertiary)] hover:text-[var(--text-secondary)]"
              )}
            >
              {t(label)}
            </button>
          ))}
        </div>
        {start !== "round" && <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={BOARD_NAME_MAX} aria-label={t("teamTactics.name")} placeholder={t("teamTactics.name")} />}

        {start === "empty" && (
          <>
            <MapSides label={t("teamTactics.pickMap")} maps={ACTIVE_DUTY_MAPS.map((map) => ({ map }))} onPick={(map, side) => make({ map, side })} />
            {extra.length > 0 && (
              <details className="group/more">
                <summary className="flex min-h-9 cursor-pointer items-center text-sm text-[var(--text-secondary)] hover:text-[var(--text-primary)] pointer-coarse:min-h-11">{t("teamTactics.otherMaps")}</summary>
                <MapSides label={t("teamTactics.otherMaps")} maps={extra.map((map) => ({ map }))} onPick={(map, side) => make({ map, side })} />
              </details>
            )}
          </>
        )}
        {start !== "empty" && !loaded && (
          <p className="flex min-h-24 items-center justify-center gap-2 text-sm text-[var(--text-secondary)]">
            {sources === "failed" ? t("common.error") : <><Loader2 className="h-4 w-4 animate-spin" aria-hidden /> {t("teamTactics.loading")}</>}
          </p>
        )}
        {start === "rival" && loaded && (rival ? (
          <>
            <div role="group" aria-label={t("teamTactics.against")} className="flex flex-wrap gap-2">
              {loaded.rivals.map((r) => (
                <button key={r.id} type="button" aria-pressed={r === rival} onClick={() => setRivalId(r.id)} className={cn(chip, r === rival ? chipOn : chipOff)}>
                  {r.name}
                </button>
              ))}
            </div>
            <MapSides label={t("teamTactics.pickMap")} maps={rival.maps} onPick={(map, side) => make({ map, fromRival: { rivalId: rival.id, side: side === "CT" ? "T" : "CT" } })} />
          </>
        ) : (
          <p className="py-8 text-center text-sm text-[var(--text-secondary)]">{t("teamTactics.noRivals")}</p>
        ))}
        {start === "round" && loaded && (
          <>
            {loaded.rivals.length > 0 && (
              <div role="group" aria-label={t("teamTactics.startRound")} className="flex flex-wrap gap-2">
                {[{ id: null, name: t("teamTactics.ourMatches") }, ...loaded.rivals].map((r) => (
                  <button key={r.id ?? "own"} type="button" aria-pressed={r.id === whose} onClick={() => pickWhose(r.id)} className={cn(chip, r.id === whose ? chipOn : chipOff)}>
                    {r.name}
                  </button>
                ))}
              </div>
            )}
            {!matches || matches === "failed" ? (
              <p className="flex min-h-24 items-center justify-center gap-2 text-sm text-[var(--text-secondary)]">
                {matches === "failed" ? t("common.error") : <><Loader2 className="h-4 w-4 animate-spin" aria-hidden /> {t("teamTactics.loading")}</>}
              </p>
            ) : matches.length > 0 ? (
              <ul className="divide-y divide-[var(--border)]">
                {matches.map((m) => (
                  <RoundPicker key={m.id} match={m} onPick={(round) => make({ fromRound: { matchId: m.id, round, ...(whose ? { rivalId: whose } : {}) } })} />
                ))}
              </ul>
            ) : (
              <p className="py-8 text-center text-sm text-[var(--text-secondary)]">{t("teamTactics.noMatches")}</p>
            )}
          </>
        )}
      </div>
    </Dialog>
  );
}

/** A match with every round as a button: the side's colour under it, lime when won, the letter of the site when a bomb went down. */
function RoundPicker({ match: m, onPick }: { match: SourceMatch; onPick: (round: number) => void }) {
  const t = useT();
  return (
    <li className="grid gap-2 py-3 first:pt-0">
      <p className="flex min-w-0 items-baseline gap-2 text-sm">
        <b className="font-semibold">{mapDisplayName(m.map)}</b>
        <span className={cn("font-mono tabular-nums", m.score[0] > m.score[1] && "text-[var(--accent-2)]")}>{m.score.join(":")}</span>
        {m.rival && <span className="truncate text-[var(--text-secondary)]">{t("teamTactics.vs", { name: m.rival })}</span>}
        <span className="ml-auto shrink-0 text-[13px] text-[var(--text-tertiary)]">{formatShortDate(m.date)}</span>
      </p>
      <div className="grid grid-cols-[repeat(auto-fill,minmax(38px,1fr))] gap-1 pointer-coarse:grid-cols-[repeat(auto-fill,minmax(44px,1fr))]">
        {m.rounds.map((r) => (
          <button
            key={r.n}
            type="button"
            onClick={() => onPick(r.n)}
            aria-label={[t("teamTactics.roundLabel", { n: r.n, side: r.side, result: t(r.won ? "teamTactics.won" : "teamTactics.lost") }), r.site && t("teamTactics.plantOn", { site: r.site })].filter(Boolean).join(", ")}
            style={{ borderBottomColor: SIDE_VAR[r.side] }}
            className={cn(
              "h-10 rounded-md border-b-[3px] font-mono text-sm font-semibold leading-[17px] tabular-nums focus-visible:shadow-[0_0_0_3px_var(--accent-glow)] focus-visible:outline-none pointer-coarse:h-11",
              r.won ? "bg-[var(--accent-2)] text-[var(--on-accent)] hover:bg-[var(--accent-2-hover)]" : "bg-[var(--surface-2)] text-[var(--text-secondary)] hover:bg-[var(--surface-4)] hover:text-[var(--text-primary)]"
            )}
          >
            {r.n}
            {r.site && <span className="block text-xs font-normal leading-[14px]">{r.site}</span>}
          </button>
        ))}
      </div>
    </li>
  );
}

const chip = "h-9 rounded-md border px-3 text-sm font-medium transition-colors focus-visible:shadow-[0_0_0_3px_var(--accent-glow)] focus-visible:outline-none pointer-coarse:h-11";
const chipOn = "border-[var(--accent)] bg-[var(--accent-muted)] text-[var(--text-primary)]";
const chipOff = "border-[var(--border)] text-[var(--text-secondary)] hover:border-[var(--border-hover)] hover:text-[var(--text-primary)]";

/** Every map with a T and a CT button; the click is the whole choice. */
function MapSides({ label, maps, onPick }: { label: string; maps: Array<{ map: string; demos?: number }>; onPick: (map: string, side: BoardSide) => void }) {
  return (
    <div>
      <p className="mb-1 text-[13px] text-[var(--text-secondary)]">{label}</p>
      <ul aria-label={label} className="grid grid-cols-1 gap-x-6 sm:grid-cols-2">
        {maps.map(({ map, demos }) => (
          <li key={map} className="flex min-h-14 items-center gap-3 border-b border-[var(--border)] py-1.5">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={mapThumbUrl(map)} alt="" className="h-10 w-10 object-contain" />
            <span className="min-w-0 flex-1 truncate font-medium">
              {mapDisplayName(map)}
              {demos != null && <span className="ml-2 font-mono text-sm tabular-nums text-[var(--text-tertiary)]">{demos}</span>}
            </span>
            {SIDES.map((side) => (
              <button
                key={side}
                type="button"
                onClick={() => onPick(map, side)}
                aria-label={`${mapDisplayName(map)} ${side}`}
                style={{ color: SIDE_VAR[side] }}
                className="h-9 w-12 rounded-md border border-[var(--border-hover)] font-mono text-sm font-bold transition-colors hover:border-current hover:bg-[var(--surface-3)] focus-visible:shadow-[0_0_0_3px_var(--accent-glow)] focus-visible:outline-none pointer-coarse:h-11"
              >
                {side}
              </button>
            ))}
          </li>
        ))}
      </ul>
    </div>
  );
}
