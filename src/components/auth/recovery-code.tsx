"use client";

import { useRef, useState } from "react";
import { Button, Checkbox, InfoPopover } from "@/components/ui";
import { useT } from "@/lib/i18n/client";
import { Field, FormError } from "./auth-fields";
import { makeRecoveryCode, type CodeError } from "./account-api";

/** Copies text; without clipboard access (http on a phone) selects it so the player can copy by hand. */
export function useCopy() {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");
  const ref = useRef<HTMLElement>(null);
  async function copy(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setState("copied");
    } catch {
      if (ref.current) window.getSelection()?.selectAllChildren(ref.current);
      setState("failed");
    }
  }
  return { state, copy, ref };
}

/** "Save the code" title with (i): tap or keyboard opens one line of detail. */
export function CodeHeading({ title, as: Tag = "h1" }: { title: string; as?: "h1" | "h2" }) {
  const t = useT();
  return (
    <div className="flex items-center gap-2">
      <Tag className="font-display text-xl font-semibold text-[var(--text-primary)] md:text-[22px]">{title}</Tag>
      <InfoPopover label={t("auth.codeInfoLabel")}>{t("auth.codeInfo")}</InfoPopover>
    </div>
  );
}

/** A code with its copy button (none where a whole message is copied instead). */
export function CodeBox({ code, copyable = true }: { code: string; copyable?: boolean }) {
  const t = useT();
  const { state, copy, ref } = useCopy();
  return (
    <>
      <div className="flex min-h-14 items-center justify-between gap-2 rounded-xl border border-[var(--border-active)] bg-[var(--surface-2)] py-1 pl-3 pr-1">
        <code
          ref={ref}
          data-testid="recovery-code"
          className="whitespace-nowrap font-mono text-[13px] font-semibold text-[var(--text-primary)] sm:text-[15px]"
        >
          {code}
        </code>
        {copyable && (
          <button
            type="button"
            onClick={() => copy(code)}
            className="min-h-11 shrink-0 rounded-lg bg-[var(--accent-muted)] px-2.5 text-[13px] font-semibold text-[var(--accent)] hover:text-[var(--accent-hover)]"
          >
            {state === "copied" ? t("auth.copied") : t("auth.copy")}
          </button>
        )}
      </div>
      {state === "failed" && <FormError>{t("auth.copyFailed")}</FormError>}
    </>
  );
}

/** The backup code, shown once: "Done" unlocks after "I saved the code". */
export function RecoveryCode({ code, onDone, doneLabel }: { code: string; onDone: () => void; doneLabel: string }) {
  const t = useT();
  const [saved, setSaved] = useState(false);
  return (
    <div className="space-y-3">
      <CodeBox code={code} />
      <Checkbox
        label={t("auth.codeSaved")}
        checked={saved}
        onChange={(e) => setSaved(e.target.checked)}
        className="min-h-11 font-medium text-[var(--text-primary)]"
      />
      <Button variant="cta" size="lg" className="w-full" disabled={!saved} onClick={onDone}>
        {doneLabel}
      </Button>
    </div>
  );
}

const ERRORS = {
  wrong_password: "auth.codeWrongPassword",
  limited: "auth.tooManyAttempts",
  failed: "common.error",
} as const satisfies Record<CodeError, string>;

/** Asks for the password and makes a code (Settings; first steps after a reload). */
export function MakeRecoveryCode({
  onCode,
  onCancel,
  cancelLabel,
  onBusy,
}: {
  onCode: (code: string) => void;
  onCancel: () => void;
  cancelLabel: string;
  /** The old code may already be replaced: don't close before the new one shows. */
  onBusy?: (busy: boolean) => void;
}) {
  const t = useT();
  const [password, setPassword] = useState("");
  const [error, setError] = useState<CodeError | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    onBusy?.(true);
    setError(null);
    const result = await makeRecoveryCode(password);
    setBusy(false);
    onBusy?.(false);
    if ("code" in result) onCode(result.code);
    else setError(result.error);
  }

  return (
    <form onSubmit={submit} className="space-y-3">
      <Field
        label={t("auth.password")}
        type="password"
        autoComplete="current-password"
        value={password}
        onChange={(e) => setPassword(e.target.value)}
        error={error && t(ERRORS[error])}
        required
        autoFocus
      />
      <Button type="submit" variant="cta" size="lg" className="w-full" disabled={busy}>
        {t("auth.codeShow")}
      </Button>
      <Button type="button" variant="secondary" className="h-11 w-full" disabled={busy} onClick={onCancel}>
        {cancelLabel}
      </Button>
    </form>
  );
}
