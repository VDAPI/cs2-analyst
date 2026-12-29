"use client";

import { createContext, useCallback, useContext, useMemo, useRef, useState } from "react";
import { Check, ClipboardList, Copy, Plus, X } from "lucide-react";
import { useToast } from "@/components/ui";
import { usePanel } from "@/components/studio/panel-state";
import { SIDE_VAR } from "@/components/studio/tones";
import { useLocale, useT } from "@/lib/i18n/client";
import { pluralForm } from "@/lib/i18n/translate";
import { cn } from "@/lib/utils/cn";
import { PLAN_LINES_MAX, PLAN_TEXT_MAX, planHas, planLines, planOf, planText, type PlanLine, type PlanOp } from "@/lib/team/plan";

interface PlanState {
  lines: PlanLine[];
  /** Sends one change; false when it did not go through (the reader has been told). */
  run: (op: PlanOp) => Promise<boolean>;
}

const PlanContext = createContext<PlanState | null>(null);

function usePlan(): PlanState {
  const value = useContext(PlanContext);
  if (!value) throw new Error("usePlan needs PlanProvider");
  return value;
}

/** The plan of the open rival; every change answers with the lines as they are now, teammates' included. */
export function PlanProvider({ url, initial, children }: { url: string; initial: PlanLine[]; children: React.ReactNode }) {
  const t = useT();
  const toast = useToast();
  const [lines, setLines] = useState(initial);
  // One change at a time: each answer is the whole list, so a late one would hide the change after it.
  const last = useRef<Promise<unknown>>(Promise.resolve());

  const send = useCallback(
    async (op: PlanOp) => {
      try {
        const res = await fetch(url, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ plan: op }) });
        const body = (await res.json().catch(() => ({}))) as { error?: string; plan?: PlanLine[] };
        if (body.plan) setLines(body.plan);
        if (res.ok) return true;
        toast({
          title: body.error === "limit" ? t("teamRival.planLimit", { n: PLAN_LINES_MAX }) : body.error === "gone" ? t("teamRival.planGone") : t("common.error"),
          variant: "error",
        });
      } catch {
        toast({ title: t("common.error"), variant: "error" });
      }
      return false;
    },
    [url, t, toast]
  );
  const run = useCallback<PlanState["run"]>(
    (op) => {
      const next = last.current.then(() => send(op));
      last.current = next;
      return next;
    },
    [send]
  );
  const value = useMemo(() => ({ lines, run }), [lines, run]);
  return <PlanContext.Provider value={value}>{children}</PlanContext.Provider>;
}

/** "+ do planu" next to an answer; a tick once the line is there. */
export function AddToPlan({ map, side, text }: Omit<PlanLine, "id">) {
  const t = useT();
  const { lines, run } = usePlan();
  const [busy, setBusy] = useState(false);
  if (planHas(lines, { map, side, text })) {
    return (
      <span className="inline-flex h-8 shrink-0 items-center gap-1.5 px-1 text-[13px] font-medium text-[var(--good)] pointer-coarse:h-11">
        <Check className="h-4 w-4" aria-hidden />
        {t("teamRival.inPlan")}
      </span>
    );
  }
  return (
    <button
      type="button"
      disabled={busy}
      aria-label={`${text}: ${t("teamRival.toPlan")}`}
      onClick={async () => {
        setBusy(true);
        await run({ op: "add", map, side, text });
        setBusy(false);
      }}
      className="inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md border border-[var(--border-hover)] px-2.5 text-[13px] font-medium text-[var(--text-primary)] transition-colors hover:border-[var(--accent)] focus-visible:shadow-[0_0_0_3px_var(--accent-glow)] focus-visible:outline-none disabled:opacity-50 pointer-coarse:h-11"
    >
      <Plus className="h-3.5 w-3.5" aria-hidden />
      {t("teamRival.toPlan")}
    </button>
  );
}

const button =
  "inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md border border-[var(--border)] px-2.5 text-[13px] font-medium text-[var(--text-primary)] transition-colors hover:border-[var(--border-hover)] focus-visible:shadow-[0_0_0_3px_var(--accent-glow)] focus-visible:outline-none disabled:opacity-50 pointer-coarse:h-11";

/** "Plan 3" next to the screen's button: how much is written, and the way down to it. */
export function PlanJump({ map }: { map: string }) {
  const t = useT();
  const { show } = usePanel("rival.plan");
  return (
    <button
      type="button"
      onClick={() => {
        show();
        document.getElementById("rival-plan")?.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" });
      }}
      className={cn(button, "h-9 border-[var(--border-hover)] text-sm")}
    >
      <ClipboardList className="h-4 w-4 text-[var(--text-secondary)]" aria-hidden />
      {t("teamRival.plan")}
      <b className="font-mono font-semibold tabular-nums">
        <PlanCount map={map} />
      </b>
    </button>
  );
}

/** Head of the plan: every answer of the sheet in one go, and the plan as a message for the team's chat. */
export function PlanTools({ map, title, answers }: { map: string; title: string; answers: Array<Omit<PlanLine, "id">> }) {
  const t = useT();
  const locale = useLocale();
  const toast = useToast();
  const { lines, run } = usePlan();
  const [busy, setBusy] = useState(false);
  const missing = answers.filter((a) => !planHas(lines, a));
  const empty = planOf(lines, map, "CT").length + planOf(lines, map, "T").length === 0;

  async function copy() {
    const text = planText({ title, map, lines, sides: { CT: t("teamRival.weDefend"), T: t("teamRival.weAttack") }, url: window.location.href.split("#")[0] });
    const ok = await navigator.clipboard.writeText(text).then(() => true, () => false);
    toast(ok ? { title: t("teamRival.planCopied"), variant: "success" } : { title: t("common.error"), variant: "error" });
  }

  return (
    <div className="ml-auto flex items-center gap-2">
      {missing.length > 0 && (
        <button
          type="button"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            for (const a of missing) if (!(await run({ op: "add", ...a }))) break;
            setBusy(false);
          }}
          className={button}
        >
          <Plus className="h-3.5 w-3.5" aria-hidden />
          {t(`teamRival.addAnswers.${pluralForm(locale, missing.length)}`, { n: missing.length })}
        </button>
      )}
      {!empty && (
        <button type="button" onClick={() => void copy()} className={button}>
          <Copy className="h-3.5 w-3.5" aria-hidden />
          {t("teamRival.planCopy")}
        </button>
      )}
    </div>
  );
}

/** How many lines the plan has on this map, for the shut panel. */
export function PlanCount({ map }: { map: string }) {
  const { lines } = usePlan();
  return <>{planOf(lines, map, "CT").length + planOf(lines, map, "T").length}</>;
}

/** Both halves of the plan, under the rival's half they answer: they attack → we defend. */
export function PlanBoard({ map }: { map: string }) {
  return (
    <div className="grid divide-[var(--border)] max-[59.99rem]:divide-y @[60rem]/studio:grid-cols-2 @[60rem]/studio:divide-x">
      <PlanSide map={map} side="CT" />
      <PlanSide map={map} side="T" />
    </div>
  );
}

function PlanSide({ map, side }: { map: string; side: PlanLine["side"] }) {
  const t = useT();
  const { lines, run } = usePlan();
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const shown = planOf(lines, map, side);
  const label = side === "CT" ? t("teamRival.weDefend") : t("teamRival.weAttack");

  async function add(e: React.FormEvent) {
    e.preventDefault();
    if (!draft.trim() || busy) return;
    setBusy(true);
    if (await run({ op: "add", map, side, text: draft })) setDraft("");
    setBusy(false);
  }

  return (
    <section aria-label={label} className="flex min-w-0 flex-col px-3 py-3 sm:px-5">
      <h3 className="mb-1 flex items-baseline gap-2 text-sm font-medium">
        <b className="font-mono text-[13px] font-semibold" style={{ color: SIDE_VAR[side] }}>
          {side}
        </b>
        {label}
      </h3>
      {shown.length > 0 && (
        <ul className="divide-y divide-[var(--border)]">
          {shown.map((l) => (
            <PlanRow key={l.id} line={l} />
          ))}
        </ul>
      )}
      {planLines(lines, map, side).length < PLAN_LINES_MAX && (
        <form onSubmit={add} className={cn("flex items-center gap-2", shown.length > 0 && "border-t border-[var(--border)]")}>
          <input
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            maxLength={PLAN_TEXT_MAX}
            placeholder={shown.length === 0 && side === "CT" ? t("teamRival.planPlaceholder") : t("teamRival.planAdd")}
            aria-label={`${label}: ${t("teamRival.planAdd")}`}
            className="h-11 min-w-0 flex-1 bg-transparent text-base text-[var(--text-primary)] placeholder:text-[var(--text-tertiary)] focus:outline-none sm:text-[15px]"
          />
          <button
            type="submit"
            disabled={busy || !draft.trim()}
            aria-label={t("teamRival.planAdd")}
            className="grid h-8 w-8 shrink-0 place-items-center rounded-md text-[var(--text-secondary)] transition-colors hover:text-[var(--text-primary)] focus-visible:shadow-[0_0_0_3px_var(--accent-glow)] focus-visible:outline-none enabled:bg-[var(--accent)] enabled:text-[var(--on-accent)] pointer-coarse:h-11 pointer-coarse:w-11"
          >
            <Plus className="h-4 w-4" aria-hidden />
          </button>
        </form>
      )}
    </section>
  );
}

/** Click a line to change it: Enter (or leaving the field) saves, Esc gives up. */
function PlanRow({ line }: { line: PlanLine }) {
  const t = useT();
  const { run } = usePlan();
  const [draft, setDraft] = useState<string | null>(null);

  async function save() {
    const text = draft?.trim();
    if (text && text !== line.text) await run({ op: "edit", id: line.id, text });
    setDraft(null);
  }

  return (
    <li className="flex items-start gap-2">
      {draft === null ? (
        <button
          type="button"
          onClick={() => setDraft(line.text)}
          aria-label={t("teamRival.planEdit", { text: line.text })}
          className="min-h-11 min-w-0 flex-1 break-words rounded-sm py-2 text-left text-[15px] leading-snug text-[var(--text-primary)] focus-visible:shadow-[inset_0_0_0_2px_var(--accent)] focus-visible:outline-none"
        >
          {line.text}
        </button>
      ) : (
        <input
          autoFocus
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={() => void save()}
          onKeyDown={(e) => {
            if (e.key === "Enter") e.currentTarget.blur();
            if (e.key === "Escape") setDraft(null);
          }}
          maxLength={PLAN_TEXT_MAX}
          aria-label={t("teamRival.planEdit", { text: line.text })}
          className="h-11 min-w-0 flex-1 bg-transparent text-base text-[var(--text-primary)] shadow-[inset_0_-2px_0_var(--accent)] focus:outline-none sm:text-[15px]"
        />
      )}
      <button
        type="button"
        onClick={() => void run({ op: "remove", id: line.id })}
        aria-label={t("teamRival.planRemove", { text: line.text })}
        className="mt-1.5 grid h-8 w-8 shrink-0 place-items-center rounded-md text-[var(--text-tertiary)] transition-colors hover:text-[var(--mistake)] focus-visible:shadow-[0_0_0_3px_var(--accent-glow)] focus-visible:outline-none pointer-coarse:mt-0 pointer-coarse:h-11 pointer-coarse:w-11"
      >
        <X className="h-4 w-4" aria-hidden />
      </button>
    </li>
  );
}

/** The plan as plain lines, for the printed sheet. */
export function PlanPrint({ map }: { map: string }) {
  const t = useT();
  const { lines } = usePlan();
  return (
    <div className="grid grid-cols-2 gap-6">
      {(["CT", "T"] as const).map((side) => (
        <div key={side}>
          <h3 className="mb-1 font-semibold">{side === "CT" ? t("teamRival.weDefend") : t("teamRival.weAttack")}</h3>
          <ul>
            {planOf(lines, map, side).map((l) => (
              <li key={l.id} className="border-t border-current/20 py-1">
                {l.text}
              </li>
            ))}
            {/* Room to write by hand in the warm-up. */}
            <li className="h-7 border-t border-current/20" />
            <li className="h-7 border-y border-current/20" />
          </ul>
        </div>
      ))}
    </div>
  );
}
