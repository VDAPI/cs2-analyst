"use client";

import { useState } from "react";
import { signIn } from "next-auth/react";
import { useRouter } from "next/navigation";
import { Button, InfoPopover } from "@/components/ui";
import { useT } from "@/lib/i18n/client";
import { AFTER_LOGIN } from "@/lib/safe-callback";
import { AuthTitle } from "./auth-shell";
import { Field, FormError } from "./auth-fields";
import { CodeHeading, RecoveryCode } from "./recovery-code";

/** New password with the backup code; then the next code, already signed in. `children` = other ways in. */
export function RecoverForm({ callback, children }: { callback: string | null; children?: React.ReactNode }) {
  const t = useT();
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [badCode, setBadCode] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [newCode, setNewCode] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setBadCode(false);
    setError("");
    try {
      const res = await fetch("/api/auth/recover", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, code, password }),
      });
      if (res.ok) {
        const { recoveryCode } = (await res.json()) as { recoveryCode: string };
        // Before the code is shown, so "Done" finds the session. If it fails
        // (sign-in limit), "Done" ends on /login, with the code saved.
        await signIn("credentials", { email, password, redirect: false }).catch(() => null);
        setNewCode(recoveryCode);
      } else if (res.status === 403) setBadCode(true);
      else setError(res.status === 429 ? t("auth.tooManyAttempts") : t("common.error"));
    } catch {
      setError(t("common.error"));
    } finally {
      setLoading(false);
    }
  }

  if (newCode) {
    return (
      <div className="space-y-3">
        <CodeHeading title={t("auth.codeNewTitle")} />
        <p className="text-[13px] text-[var(--text-secondary)]">{t("auth.passwordChanged")}</p>
        <RecoveryCode code={newCode} onDone={() => router.push(callback ?? AFTER_LOGIN)} doneLabel={t("auth.done")} />
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <form onSubmit={submit} className="space-y-3">
        <AuthTitle>{t("auth.forgot")}</AuthTitle>
        <Field
          label={t("auth.email")}
          type="email"
          autoComplete="username"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder={t("auth.emailPlaceholder")}
          required
        />
        <Field
          label={t("auth.codeLabel")}
          info={<InfoPopover label={t("auth.codeInfoLabel")}>{`${t("auth.recoverNoCode")} ${t("auth.recoverNewCode")}`}</InfoPopover>}
          className="font-mono uppercase"
          placeholder="XXXXX-XXXXX-XXXXX-XXXXX"
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          maxLength={64}
          value={code}
          onChange={(e) => setCode(e.target.value)}
          error={badCode && `${t("auth.invalidCode")} ${t("auth.recoverNewCode")}`}
          required
        />
        <Field
          label={t("auth.newPassword")}
          type="password"
          autoComplete="new-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          minLength={8}
          maxLength={200}
          required
        />
        <Button type="submit" variant="cta" size="lg" className="w-full" disabled={loading}>
          {t("auth.changePassword")}
        </Button>
        <FormError>{error}</FormError>
      </form>
      {children}
    </div>
  );
}
