"use client";

import { useState } from "react";
import { Button, Input } from "@/components/ui";
import { useLocale, useT } from "@/lib/i18n/client";
import { pluralForm } from "@/lib/i18n/translate";
import { steamIdFrom, type Suggestion } from "@/lib/team/squad";
import { cn } from "@/lib/utils/cn";

const chip =
  "inline-flex h-9 max-w-full items-center gap-2 rounded-md border border-[var(--border-hover)] px-3 text-sm font-medium text-[var(--text-primary)] transition-colors hover:border-[var(--accent)] hover:bg-[var(--accent-muted)] focus-visible:shadow-[0_0_0_3px_var(--accent-glow)] focus-visible:outline-none disabled:opacity-40 pointer-coarse:h-11";

/** "Who is this in demos": one tap on a nick; the SteamID only for a player no demo shows. */
export function IdentityPicker({
  choices,
  busy,
  onPick,
  onUseLinked,
}: {
  choices: Suggestion[];
  busy: boolean;
  onPick: (steamId: string) => Promise<unknown>;
  /** Given when a hand-picked account hides the linked Steam. */
  onUseLinked?: () => Promise<unknown>;
}) {
  const t = useT();
  const locale = useLocale();
  const [other, setOther] = useState(choices.length === 0);
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-2">
      {choices.map((c) => (
        <button key={c.steamId} type="button" disabled={busy} onClick={() => void onPick(c.steamId)} className={chip}>
          <span className="truncate">{c.name}</span>
          {c.matches !== null && (
            <span className="font-mono text-[13px] font-normal tabular-nums text-[var(--text-secondary)]">
              {t(`teamSquad.matches.${pluralForm(locale, c.matches)}`, { n: c.matches })}
            </span>
          )}
        </button>
      ))}
      {onUseLinked && (
        <button type="button" disabled={busy} onClick={() => void onUseLinked()} className={chip}>
          {t("teamSquad.useLinked")}
        </button>
      )}
      {other ? (
        <SteamIdForm submit={t("common.save")} busy={busy} onSubmit={onPick} />
      ) : (
        <Button type="button" variant="ghost" size="sm" className="h-9 text-[var(--text-secondary)] pointer-coarse:h-11" onClick={() => setOther(true)}>
          {t("teamSquad.otherAccount")}
        </Button>
      )}
    </div>
  );
}

/** A SteamID64 or a profile link, checked before anything is sent. */
export function SteamIdForm({
  submit,
  busy,
  onSubmit,
  className,
}: {
  submit: string;
  busy: boolean;
  onSubmit: (steamId: string) => Promise<unknown>;
  className?: string;
}) {
  const t = useT();
  const [text, setText] = useState("");
  const [bad, setBad] = useState(false);
  return (
    <form
      className={cn("w-full max-w-md", className)}
      onSubmit={async (e) => {
        e.preventDefault();
        const id = steamIdFrom(text);
        setBad(!id);
        if (id && (await onSubmit(id))) setText("");
      }}
    >
      <div className="flex gap-2">
        <Input
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setBad(false);
          }}
          placeholder={t("teamSquad.steamId")}
          aria-label={t("teamSquad.steamId")}
          aria-invalid={bad}
          autoComplete="off"
          className="h-9 min-w-0 py-0 pointer-coarse:h-11"
        />
        <Button type="submit" variant="secondary" className="h-9 shrink-0 pointer-coarse:h-11" disabled={busy || !text.trim()}>
          {submit}
        </Button>
      </div>
      {bad && (
        <p role="alert" className="mt-1.5 text-[13px] text-[var(--mistake)]">
          {t("teamSquad.steamIdBad")}
        </p>
      )}
    </form>
  );
}
