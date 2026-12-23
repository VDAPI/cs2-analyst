"use client";

import { useState } from "react";
import { signIn } from "next-auth/react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui";
import { useT } from "@/lib/i18n/client";
import { AFTER_LOGIN, inviteCodeIn, invitedPlayerIn, withCallback } from "@/lib/safe-callback";
import { AuthLink, AuthTitle } from "./auth-shell";
import { Field, FormError } from "./auth-fields";
import { CodeHeading, MakeRecoveryCode, RecoveryCode } from "./recovery-code";
import { joinTeam, keepPassword, makeRecoveryCode } from "./account-api";
import { Consent } from "./consent";

/** The error code authorize() throws when sign-ins hit the rate limit (src/lib/auth.ts). */
const RATE_LIMITED = "RATE_LIMITED";

type Problem = { field: "nick" | "email" | "password" | "form"; text: React.ReactNode } | null;

/**
 * Email and password. After "register" the player goes on to /welcome (nick,
 * team, backup code); someone with a team invite gives the nick here, joins
 * at once and only saves the code.
 */
export function CredentialsForm({ mode, callback }: { mode: "login" | "register"; callback: string | null }) {
  const router = useRouter();
  const t = useT();
  const inviteCode = mode === "register" ? inviteCodeIn(callback) : null;
  const [nick, setNick] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [problem, setProblem] = useState<Problem>(null);
  const [loading, setLoading] = useState(false);
  // Invited players: the backup code (null = making it failed, ask again) and the team's address.
  const [joined, setJoined] = useState<{ code: string | null; next: string } | null>(null);
  const at = (field: NonNullable<Problem>["field"]) => (problem?.field === field ? problem.text : null);

  async function register(): Promise<Problem> {
    const name = nick.trim();
    if (inviteCode && !name) return { field: "nick", text: t("auth.nickInvalid") };
    const res = await fetch("/api/auth/register", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: name || undefined, email, password }),
    });
    if (res.ok) return null;
    if (res.status === 429) return { field: "form", text: t("auth.tooManyAttempts") };
    if (res.status === 409) {
      return {
        field: "email",
        text: (
          <div className="-my-2.5">
            {t("auth.emailTaken")} <AuthLink href={withCallback("/login", callback)}>{t("auth.signIn")}</AuthLink>
          </div>
        ),
      };
    }
    const body = (await res.json().catch(() => ({}))) as { code?: string };
    return body.code === "email_refused"
      ? { field: "email", text: t("auth.emailRefused") }
      : { field: "form", text: t("auth.registerFailed") };
  }

  async function enter(): Promise<Problem> {
    if (mode === "register") {
      const refused = await register();
      if (refused) return refused;
    }
    const result = await signIn("credentials", { email, password, redirect: false });
    if (result?.error) {
      return result.error === RATE_LIMITED
        ? { field: "form", text: t("auth.tooManyAttempts") }
        : { field: "password", text: t("auth.invalidCredentials") };
    }
    if (mode === "login") {
      router.push(callback ?? AFTER_LOGIN);
    } else if (inviteCode && callback) {
      // Not joined (full, link replaced): the invite page says why.
      const next = (await joinTeam(inviteCode, invitedPlayerIn(callback))) ?? callback;
      const made = await makeRecoveryCode(password);
      setJoined({ code: "code" in made ? made.code : null, next });
    } else {
      keepPassword(password);
      router.push(withCallback("/welcome", callback));
    }
    return null;
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setProblem(null);
    const found = await enter().catch((): Problem => ({ field: "form", text: t("common.error") }));
    setProblem(found);
    // On success the button stays busy until the next screen.
    if (found) setLoading(false);
  }

  if (joined) {
    const done = () => router.push(joined.next);
    return (
      <div className="space-y-3">
        <CodeHeading title={t("auth.codeTitle")} />
        <p className="text-[13px] text-[var(--text-secondary)]">{t("auth.codeHint")}</p>
        {joined.code ? (
          <RecoveryCode code={joined.code} onDone={done} doneLabel={t("auth.done")} />
        ) : (
          <MakeRecoveryCode onCode={(code) => setJoined({ ...joined, code })} onCancel={done} cancelLabel={t("auth.later")} />
        )}
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="space-y-3">
      {inviteCode && <AuthTitle>{t("auth.registerInvitedTitle")}</AuthTitle>}
      {inviteCode && (
        <Field
          label={t("auth.nick")}
          autoComplete="nickname"
          value={nick}
          onChange={(e) => setNick(e.target.value)}
          maxLength={50}
          error={at("nick")}
          required
        />
      )}
      <Field
        label={t("auth.email")}
        type="email"
        autoComplete="email"
        value={email}
        onChange={(e) => setEmail(e.target.value)}
        placeholder={t("auth.emailPlaceholder")}
        error={at("email")}
        required
      />
      <Field
        label={t(mode === "register" ? "auth.passwordNew" : "auth.password")}
        type="password"
        autoComplete={mode === "register" ? "new-password" : "current-password"}
        value={password}
        onChange={(e) => setPassword(e.target.value)}
        minLength={mode === "register" ? 8 : undefined}
        maxLength={200}
        error={at("password")}
        required
      />
      <Button type="submit" variant="cta" size="lg" className="w-full" disabled={loading}>
        {mode === "login"
          ? t(loading ? "auth.signingIn" : "auth.signIn")
          : t(loading ? "auth.creatingAccount" : inviteCode ? "auth.inviteJoin" : "auth.createAccount")}
      </Button>
      <FormError>{at("form")}</FormError>
      {inviteCode && <Consent />}
    </form>
  );
}
