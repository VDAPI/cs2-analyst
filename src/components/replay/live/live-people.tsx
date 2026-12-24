"use client";

import { useEffect, useRef, useState } from "react";
import { Link2, Radio, Users } from "lucide-react";
import { shareOrCopy } from "@/components/share/share-button";
import { Button, useToast } from "@/components/ui";
import { useT } from "@/lib/i18n/client";
import { canLead } from "@/lib/live/rules";
import { cn } from "@/lib/utils/cn";
import type { LiveView } from "./controller";
import { useLive } from "./live-provider";

type Presence = "with" | "alone" | "away";
interface Person {
  userId: string;
  name: string;
  presence: Presence;
}

/** Everybody in the team but the leader, those watching first. `me`: this tab knows itself before the server says so. */
function peopleOf(view: LiveView, me: string): Person[] {
  const leader = view.session?.leader.userId;
  const here = new Map(view.members.map((m) => [m.userId, m]));
  const presence = (id: string): Presence => {
    if (id === me && view.role !== "none") return view.role === "solo" ? "alone" : "with";
    const m = here.get(id);
    return !m ? "away" : m.following ? "with" : "alone";
  };
  const rank: Record<Presence, number> = { with: 0, alone: 1, away: 2 };
  return view.team
    .filter((p) => p.userId !== leader)
    .map((p) => ({ ...p, presence: presence(p.userId) }))
    .sort((a, b) => rank[a.presence] - rank[b.presence]);
}

const initials = (name: string) => [...name.trim()].slice(0, 2).join("").toUpperCase() || "?";

const avatarStyle: Record<Presence, string> = {
  with: "bg-[var(--accent)] text-[var(--on-accent)]",
  alone: "border-2 border-[var(--accent)] bg-[var(--surface-1)] text-[var(--text-primary)]",
  away: "border border-dashed border-[var(--text-disabled)] bg-[var(--surface-1)] text-[var(--text-tertiary)]",
};

function Avatar({ person, className }: { person: Person; className?: string }) {
  return (
    <span
      aria-hidden
      className={cn("flex h-8 w-8 shrink-0 items-center justify-center rounded-full font-mono text-xs font-semibold", avatarStyle[person.presence], className)}
    >
      {initials(person.name)}
    </span>
  );
}

/**
 * Who is watching: the avatars open the list, with the team's link in it.
 * `leads` (a phone's bottom strip): who leads stands on the button too, and
 * the list opens upwards; `offline`: that person vanished.
 */
export function LivePeople({ leads, offline }: { leads?: string; offline?: boolean }) {
  const t = useT();
  const toast = useToast();
  const live = useLive();
  const leading = live?.view.role === "leading";
  // The leader starts here: the first thing they need is the link.
  const [open, setOpen] = useState(leading && live.view.fresh);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      setOpen(false);
      button.current?.focus();
    };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  if (!live?.view.session) return null;
  const { view, controller, matchId, viewer } = live;
  const leader = view.session?.leader.userId;
  const mayLead = !leading && canLead(viewer.team?.role);
  const people = peopleOf(view, viewer.userId);
  const here = people.filter((p) => p.presence !== "away").length;
  const label = t("replay2d.live.watchingCount", { n: here, total: people.length });

  async function copy() {
    const url = `${window.location.origin}/replay/${matchId}?live=1`;
    const ok = await shareOrCopy(url, t("replay2d.live.title"));
    if (ok === "sheet") return;
    toast(ok ? { title: t("replay2d.live.copied"), variant: "success" } : { title: t("replay2d.live.copyFailed", { url }), variant: "info", duration: 15000 });
  }

  return (
    // On a phone the list hangs from the whole row, in the middle of the screen.
    <div ref={root} className={cn("flex", leads ? "min-w-0 flex-1" : "lg:relative")}>
      <button
        ref={button}
        type="button"
        aria-expanded={open}
        aria-label={label}
        title={label}
        onClick={() => setOpen((o) => !o)}
        className={cn(
          "rounded-lg text-sm focus-visible:shadow-[0_0_0_3px_var(--accent-glow)] focus-visible:outline-none",
          leads
            ? "flex h-11 min-w-0 flex-1 flex-col justify-center text-left"
            : "flex h-10 items-center gap-2 border border-[var(--border)] bg-[var(--surface-2)] px-2 hover:border-[var(--border-hover)]",
          !leads && open && "border-[var(--border-active)]"
        )}
      >
        {leads ? (
          <span className="w-full truncate leading-5">{leads}</span>
        ) : (
          <span className="hidden items-center gap-1 xl:flex">
            {people.slice(0, 5).map((p) => (
              <Avatar key={p.userId} person={p} className="h-7 w-7" />
            ))}
          </span>
        )}
        <span className={cn("flex items-center", leads ? cn("gap-1 text-[13px] leading-4 text-[var(--text-tertiary)]", open && "text-[var(--accent-hover)]") : "gap-2")}>
          <Users className={cn(leads ? "h-3.5 w-3.5" : "h-[18px] w-[18px] text-[var(--text-secondary)] xl:hidden")} aria-hidden />
          <span className="font-mono">
            {here}/{people.length}
          </span>
          {offline && <span className="ml-1 text-[var(--warning)]">{t("replay2d.live.offline")}</span>}
        </span>
      </button>
      {open && (
        <div
          role="group"
          aria-label={t("replay2d.live.watching")}
          className={cn(
            "absolute z-40 w-[min(20rem,calc(100vw-16px))] rounded-xl border border-[var(--border-hover)] bg-[var(--surface-2)] p-3 text-sm shadow-[var(--shadow-lg)]",
            leads ? "bottom-full right-2 mb-1 sm:left-2 sm:right-auto" : "left-1/2 top-full mt-1 -translate-x-1/2 lg:left-auto lg:right-0 lg:w-64 lg:translate-x-0"
          )}
        >
          <p className="label-overline text-[var(--text-secondary)]">{t("replay2d.live.watching")}</p>
          <ul className="mt-2 max-h-56 space-y-1 overflow-y-auto">
            {people.map((p) => (
              <li key={p.userId} className="flex min-h-9 items-center gap-2.5 text-sm">
                <Avatar person={p} />
                <span className={cn("min-w-0 flex-1 truncate", p.presence === "away" && "text-[var(--text-tertiary)]")}>{p.name}</span>
                <span className="shrink-0 text-xs text-[var(--text-tertiary)]">
                  {p.userId === viewer.userId
                    ? t("replay2d.live.you")
                    : p.presence !== "with" && t(p.presence === "alone" ? "replay2d.live.alone" : "replay2d.live.away")}
                </span>
              </li>
            ))}
          </ul>
          <Button variant={leading ? "primary" : "secondary"} className="mt-3 w-full" onClick={() => void copy()}>
            <Link2 className="h-4 w-4" aria-hidden />
            {t("replay2d.live.copyLink")}
          </Button>
          {mayLead && (
            <Button variant="secondary" className="mt-2 w-full" disabled={view.busy} onClick={() => void controller.lead()}>
              <Radio className="h-4 w-4" aria-hidden />
              {t(viewer.userId === leader ? "replay2d.live.leadHere" : "replay2d.live.takeOver")}
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
