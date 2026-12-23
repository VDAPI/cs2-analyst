"use client";

import { useEffect } from "react";
import { useSession } from "next-auth/react";
import { AlertCircle, CheckCircle } from "lucide-react";
import { useT } from "@/lib/i18n/client";
import type { MessageKey } from "@/lib/i18n/translate";
import { cn } from "@/lib/utils/cn";

const LINKED: Record<string, MessageKey> = {
  steam: "settings.steamLinked",
  faceit: "settings.faceitLinked",
};

/** `?error=` values set by the Steam and FACEIT link routes. */
const ERROR: Record<string, MessageKey> = {
  "steam-already-linked": "settings.steamTaken",
  "steam-link-failed": "settings.steamLinkFailed",
  "faceit-already-linked": "settings.faceitTaken",
  "faceit-link-failed": "settings.faceitFailed",
  "faceit-denied": "settings.faceitFailed",
  "faceit-session-lost": "settings.faceitSessionLost",
  "faceit-not-configured": "settings.faceitUnavailable",
};

/** Result of linking an account, after coming back from Steam or FACEIT. */
export function LinkNotice({ linked, error }: { linked?: string; error?: string }) {
  const t = useT();
  const { update } = useSession();
  const good = linked ? LINKED[linked] : undefined;
  const bad = error ? ERROR[error] : undefined;

  useEffect(() => {
    // The session token still says "not linked". Once per link; `update` changes identity on every call.
    if (good) void update();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [good]);

  const message = bad ?? good;
  if (!message) return null;
  const Icon = bad ? AlertCircle : CheckCircle;
  return (
    <p
      role={bad ? "alert" : "status"}
      className={cn(
        "flex items-start gap-2 border-b border-[var(--border)] px-3 py-2.5 text-sm sm:px-5",
        bad ? "bg-[var(--mistake-muted)] text-[var(--mistake)]" : "bg-[var(--good-muted)] text-[var(--good)]"
      )}
    >
      <Icon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
      {t(message)}
    </p>
  );
}
