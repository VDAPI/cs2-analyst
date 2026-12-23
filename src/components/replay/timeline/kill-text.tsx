"use client";

import { AlertBadge } from "./alert-badge";
import { useT } from "@/lib/i18n/client";
import type { TFunction } from "@/lib/i18n/format";
import type { FindingView } from "@/lib/findings/view";
import { clockAt } from "@/lib/replay/clock";
import type { Alive, RoundKill } from "@/lib/replay/round-state";
import type { RoundData, Side } from "@/lib/replay/types";
import { WEAPON_LABEL } from "@/lib/utils/weapons";

/** What killed them, also when it wasn't a gun ("Ogień", "Nóż", "Upadek"). */
export function killWeaponLabel(weapon: string, t: TFunction): string {
  const w = weapon.toLowerCase().replace(/^weapon_|_off$/g, "");
  if (w in WEAPON_LABEL) return WEAPON_LABEL[w];
  if (w === "hegrenade") return "HE";
  if (w === "taser") return "Zeus";
  if (/molotov|inferno|incgrenade/.test(w)) return t("replay2d.timeline.fire");
  if (/knife|bayonet/.test(w)) return t("replay2d.timeline.knife");
  if (/c4/.test(w)) return t("replay2d.timeline.bomb");
  if (/^(world|worldspawn|)$/.test(w)) return t("replay2d.timeline.fall");
  return weapon;
}

export const sideText = (side: Side | null): string =>
  side === "CT" ? "text-[var(--ct-blue)]" : side === "T" ? "text-[var(--t-gold)]" : "text-[var(--text-secondary)]";

/** "3v2" in the sides' colours. */
export function AliveVs({ alive }: { alive: Alive }) {
  return (
    <span className="whitespace-nowrap font-mono font-semibold">
      <span className={sideText("CT")}>{alive.CT}</span>
      <span className="font-normal text-[var(--text-tertiary)]">v</span>
      <span className={sideText("T")}>{alive.T}</span>
    </span>
  );
}

/** "3v2 → 2v2": what the kill changed. */
export function AliveChange({ kill }: { kill: RoundKill }) {
  return (
    <span className="inline-flex gap-1.5 whitespace-nowrap font-mono">
      <AliveVs alive={kill.before} />
      <span className="text-[var(--text-tertiary)]">→</span>
      <AliveVs alive={kill.after} />
    </span>
  );
}

/** The kill in one line, with the mistake behind it. */
export function KillSummary({
  kill,
  finding,
  round,
}: {
  kill: RoundKill;
  finding: FindingView | undefined;
  round: Pick<RoundData, "bombEvents"> & { freezeEnd: number };
}) {
  const t = useT();
  return (
    <div className="grid gap-1.5">
      <div className="flex items-center gap-2 text-sm">
        <span className="font-mono text-[13px] text-[var(--text-secondary)]">{clockAt(round, kill.tick)}</span>
        {kill.attackerSide && <span className={`max-w-40 truncate font-semibold ${sideText(kill.attackerSide)}`}>{kill.attackerName}</span>}
        <span className="whitespace-nowrap font-mono text-xs text-[var(--text-secondary)]">{killWeaponLabel(kill.weapon, t)}</span>
        <span className={`max-w-40 truncate font-semibold ${sideText(kill.victimSide)}`}>{kill.victimName}</span>
        <span className="ml-2 text-[13px]">
          <AliveChange kill={kill} />
        </span>
      </div>
      {finding && (
        <div className="flex items-center gap-1.5 text-[13px] font-semibold text-[var(--mistake)]">
          <AlertBadge size={16} />
          {finding.label}
        </div>
      )}
    </div>
  );
}
