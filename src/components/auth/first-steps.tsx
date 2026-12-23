"use client";

import { useEffect, useState } from "react";
import { useSession } from "next-auth/react";
import { useRouter } from "next/navigation";
import { ChevronLeft, Copy } from "lucide-react";
import { Button, InitialsAvatar } from "@/components/ui";
import { useT } from "@/lib/i18n/client";
import { AFTER_LOGIN, inviteCodeFrom, inviteCodeIn, invitedPlayerIn, UNSAVED_CODE_COOKIE } from "@/lib/safe-callback";
import { TEAM_NAME_MAX } from "@/lib/team/roster";
import { AuthTitle, StepBar } from "./auth-shell";
import { Field, FormError } from "./auth-fields";
import { CodeHeading, MakeRecoveryCode, RecoveryCode, useCopy } from "./recovery-code";
import { joinTeam, keepPassword, keptPassword, makeRecoveryCode } from "./account-api";

type Step = "nick" | "team" | "code" | "squad";

interface FirstStepsProps {
  callback: string | null;
  name: string;
  /** Password account without a backup code yet (Steam accounts have none). */
  needsCode: boolean;
  /** Invite code of the team this player owns (after "team", and on a reload). */
  squadCode: string | null;
}

/** A reload can't show the code again (only its hash is stored), so /welcome offers a new one until the player has it. */
function rememberUnsavedCode(unsaved: boolean) {
  document.cookie = `${UNSAVED_CODE_COOKIE}=1; path=/welcome; samesite=lax; max-age=${unsaved ? 3600 : 0}`;
}

/** /welcome: nick, team or solo, backup code, link for the squad. */
export function FirstSteps(props: FirstStepsProps) {
  const t = useT();
  const router = useRouter();
  const { update } = useSession();
  // The steps are decided once; `props` follows the server (a refresh after each write).
  const [start] = useState(props);
  const invite = inviteCodeIn(start.callback);
  const [solo, setSolo] = useState(false);
  const [step, setStep] = useState<Step>("nick");
  const [nick, setNick] = useState(start.name);
  const [team, setTeam] = useState("");
  /** On the team step: joining somebody's team instead of making one. */
  const [joining, setJoining] = useState(false);
  const [teamCode, setTeamCode] = useState("");
  const [code, setCode] = useState<string | null>(null);
  // Taken over from /register once, so it is gone when this screen is.
  const [password] = useState(keptPassword);
  useEffect(() => keepPassword(null), []);
  const [next, setNext] = useState(start.callback ?? AFTER_LOGIN);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const steps: Step[] = ["nick"];
  if (!invite && !start.squadCode) steps.push("team");
  if (start.needsCode) steps.push("code");
  if (!invite && !solo) steps.push("squad");

  function showCode(made: string) {
    rememberUnsavedCode(true);
    setCode(made);
  }

  /** The code is noted down, or put off to Settings. */
  function leaveCode() {
    rememberUnsavedCode(false);
    void advance("code");
  }

  /** Moves past `from`; `skipSquad` for "solo", whose state is not set yet. */
  async function advance(from: Step, skipSquad = solo, target = next) {
    let to = steps[steps.indexOf(from) + 1] as Step | undefined;
    if (to === "squad" && skipSquad) to = undefined;
    if (!to) {
      router.push(target);
      return;
    }
    if (to === "code" && !code) {
      const made = password ? await makeRecoveryCode(password) : null;
      if (made && "code" in made) showCode(made.code);
    }
    setStep(to);
    setBusy(false);
  }

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError("");
    try {
      await action();
    } catch {
      setError(t("common.error"));
      setBusy(false);
    }
  }

  function fail(text: string) {
    setError(text);
    setBusy(false);
  }

  const saveNick = () =>
    run(async () => {
      const name = nick.trim();
      if (!name || name.length > 50) return fail(t("auth.nickInvalid"));
      if (name !== props.name) {
        const res = await fetch("/api/user/profile", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ name }),
        });
        if (!res.ok) return fail(t("common.error"));
        // The JWT carries the name: refresh it so the header shows the new one.
        await update();
        router.refresh();
      }
      // Not joined (full, link replaced): the invite page says why.
      const target = (invite && (await joinTeam(invite, invitedPlayerIn(start.callback)))) || next;
      setNext(target);
      await advance("nick", solo, target);
    });

  const saveTeam = () =>
    run(async () => {
      const name = team.trim();
      if (name.length < 2) return fail(t("auth.teamInvalid"));
      const res = await fetch("/api/teams", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name }),
      });
      if (!res.ok) return fail(t("common.error"));
      router.refresh(); // brings squadCode
      await advance("team");
    });

  const joinByCode = () =>
    run(async () => {
      const target = await joinTeam(inviteCodeFrom(teamCode));
      if (!target) return fail(t("auth.inviteCodeBad"));
      setNext(target);
      setSolo(true); // the captain has the squad's link, this player doesn't need one
      await advance("team", true, target);
    });

  const goSolo = () => {
    setSolo(true);
    void run(() => advance("team", true));
  };

  const submit = (action: () => void) => (e: React.FormEvent) => {
    e.preventDefault();
    action();
  };
  const n = steps.indexOf(step) + 1;

  return (
    <div className="relative space-y-3">
      <StepBar
        n={n}
        total={steps.length}
        label={t("auth.step", { n, total: steps.length })}
      />

      {step === "nick" && (
        <form onSubmit={submit(saveNick)} className="space-y-3">
          <AuthTitle>{t("auth.nickTitle")}</AuthTitle>
          <Field
            bare
            label={t("auth.nick")}
            autoComplete="nickname"
            value={nick}
            onChange={(e) => setNick(e.target.value)}
            maxLength={50}
            error={error}
            required
            autoFocus
          />
          <Button type="submit" variant="cta" size="lg" className="w-full" disabled={busy}>
            {t(invite ? "auth.inviteJoin" : "auth.next")}
          </Button>
        </form>
      )}

      {step === "team" && (
        <form key={joining ? "join" : "new"} onSubmit={submit(joining ? joinByCode : saveTeam)} className="space-y-3">
          <div className="flex h-7 items-center">
            <button
              type="button"
              disabled={busy}
              onClick={() => setStep("nick")}
              aria-label={t("auth.back")}
              title={t("auth.back")}
              className="-ml-3 grid h-11 w-11 shrink-0 place-items-center rounded-lg text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            >
              <ChevronLeft className="h-5 w-5" aria-hidden />
            </button>
            <AuthTitle>{t("auth.teamTitle")}</AuthTitle>
          </div>
          {joining ? (
            <Field
              label={t("auth.inviteCodeField")}
              autoComplete="off"
              spellCheck={false}
              value={teamCode}
              onChange={(e) => setTeamCode(e.target.value)}
              maxLength={200}
              error={error}
              required
              autoFocus
            />
          ) : (
            <Field
              bare
              label={t("auth.teamName")}
              placeholder={t("auth.teamName")}
              autoComplete="off"
              value={team}
              onChange={(e) => setTeam(e.target.value)}
              minLength={2}
              maxLength={TEAM_NAME_MAX}
              error={error}
              required
              autoFocus
            />
          )}
          <Button type="submit" variant="cta" size="lg" className="w-full" disabled={busy}>
            {t(joining ? "auth.inviteJoin" : "auth.createTeam")}
          </Button>
          <div className="grid grid-cols-2 gap-2">
            <Button
              variant="secondary"
              className="h-11 px-2"
              disabled={busy}
              onClick={() => {
                setError("");
                setJoining(!joining);
              }}
              type="button"
            >
              {t(joining ? "auth.newTeam" : "auth.haveInvite")}
            </Button>
            <Button variant="secondary" className="h-11 px-2" disabled={busy} onClick={goSolo} type="button">
              {t("auth.solo")}
            </Button>
          </div>
        </form>
      )}

      {step === "code" && (
        <>
          <CodeHeading title={t("auth.codeTitle")} />
          <p className="text-[13px] text-[var(--text-secondary)]">{t("auth.codeHint")}</p>
          {code ? (
            <RecoveryCode code={code} onDone={leaveCode} doneLabel={t(n < steps.length ? "auth.next" : "auth.done")} />
          ) : (
            <MakeRecoveryCode onCode={showCode} onCancel={leaveCode} cancelLabel={t("auth.later")} />
          )}
        </>
      )}

      {step === "squad" && <Squad name={nick} inviteCode={props.squadCode} onDone={() => advance("squad")} />}
    </div>
  );
}

/** The team's invite link for the other four. */
function Squad({ name, inviteCode, onDone }: { name: string; inviteCode: string | null; onDone: () => void }) {
  const t = useT();
  const { state, copy, ref } = useCopy();
  // Only ever rendered in the browser: the first step is the nick.
  const url = inviteCode ? `${window.location.origin}/team/join/${inviteCode}` : "";
  return (
    <>
      <AuthTitle>{t("auth.inviteSquad")}</AuthTitle>
      <div className="flex gap-2" aria-hidden>
        <InitialsAvatar name={name} size="sm" />
        {[1, 2, 3, 4].map((i) => (
          <span key={i} className="h-8 w-8 rounded-full border border-dashed border-[var(--border-active)]" />
        ))}
      </div>
      <p
        ref={ref as React.RefObject<HTMLParagraphElement>}
        aria-label={t("auth.inviteLink")}
        data-testid="squad-link"
        className="min-h-11 truncate rounded-lg border border-[var(--border)] bg-[var(--surface-4)] px-3 py-3 text-right font-mono text-[13px] text-[var(--text-primary)] [direction:rtl]"
      >
        {/* Cut at the start when it doesn't fit: the code at the end is what matters. */}
        <bdi dir="ltr">{url}</bdi>
      </p>
      <Button variant="cta" size="lg" className="w-full" disabled={!url} onClick={() => copy(url)}>
        <Copy className="h-4 w-4" aria-hidden />
        {t(state === "copied" ? "auth.copied" : "auth.copyLink")}
      </Button>
      <FormError>{state === "failed" && t("auth.copyFailed")}</FormError>
      <Button variant="secondary" className="h-11 w-full" onClick={onDone}>
        {t("auth.done")}
      </Button>
    </>
  );
}
