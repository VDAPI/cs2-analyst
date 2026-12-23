import Link from "next/link";
import { ChevronLeft, Crosshair } from "lucide-react";
import { LanguageSwitcher } from "@/components/i18n/language-switcher";
import { cn } from "@/lib/utils/cn";

function Logo() {
  return (
    <Link href="/" className="flex min-h-11 w-fit items-center gap-2.5">
      <span className="flex h-9 w-9 items-center justify-center rounded-[10px] bg-[var(--accent)]">
        <Crosshair className="h-[18px] w-[18px] text-[var(--on-accent)]" strokeWidth={2.5} aria-hidden />
      </span>
      <span className="font-display text-lg font-semibold text-[var(--text-primary)]">
        CS2 <span className="text-[var(--text-secondary)]">Analyst</span>
      </span>
    </Link>
  );
}

const CARD = "overflow-hidden rounded-2xl border border-[var(--border-hover)] bg-[var(--surface-1)]";

/** Frame of the entry screens (login, first steps, invite, password reset): logo, language, one card. */
export function AuthShell({ children }: { children: React.ReactNode }) {
  return (
    <main className="flex min-h-dvh flex-col items-center px-4 py-6 md:justify-center md:py-10">
      <div className="w-full max-w-sm space-y-4 animate-fade-in">
        <div className="flex items-center justify-between">
          <Logo />
          <LanguageSwitcher />
        </div>
        <div
          className={cn(
            CARD,
            "bg-[radial-gradient(420px_200px_at_50%_-40px,var(--accent-muted),transparent_70%)] p-4 md:p-6"
          )}
        >
          {children}
        </div>
      </div>
    </main>
  );
}

/** The register screen: what the app is about beside (on a phone, above) the form. */
export function AuthSplitShell({ hero, children }: { hero: React.ReactNode; children: React.ReactNode }) {
  return (
    <main className="flex min-h-dvh justify-center md:items-center md:p-6">
      <div
        className={cn(
          CARD,
          "w-full max-w-[1232px] max-md:rounded-none max-md:border-0 lg:grid lg:grid-cols-[minmax(0,1fr)_420px]"
        )}
      >
        <div className="flex flex-col lg:border-r lg:border-[var(--border)]">
          <div className="flex h-14 shrink-0 items-center justify-between border-b border-[var(--border)] px-4 md:h-[60px] md:px-6">
            <Logo />
            <LanguageSwitcher />
          </div>
          {hero}
        </div>
        <div className="border-t border-[var(--border)] px-4 py-3 md:px-7 md:py-5 lg:border-t-0">{children}</div>
      </div>
    </main>
  );
}

export function AuthTitle({ children }: { children: React.ReactNode }) {
  return <h1 className="font-display text-balance text-xl font-semibold leading-tight text-[var(--text-primary)] md:text-[22px]">{children}</h1>;
}

/** "‹ Back" and the step count of a first-steps card; without "Back" the count sits beside the title. */
export function StepBar({ onBack, backLabel, n, total, label }: { onBack?: () => void; backLabel: string; n: number; total: number; label: string }) {
  if (total < 2) return null;
  return (
    <div className={cn("flex items-center justify-between text-[13px]", onBack ? "-mt-2 min-h-11" : "absolute right-0 top-0 min-h-7")}>
      {onBack && (
        <button
          type="button"
          onClick={onBack}
          className="-ml-1 flex min-h-11 items-center gap-1 pr-2 font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
        >
          <ChevronLeft className="h-4 w-4" aria-hidden />
          {backLabel}
        </button>
      )}
      <span className="font-mono text-[var(--text-tertiary)]" aria-label={label}>
        {n}/{total}
      </span>
    </div>
  );
}

export function AuthDivider({ label }: { label: string }) {
  return (
    <div className="flex items-center gap-2.5 text-xs text-[var(--text-tertiary)]">
      <div className="h-px flex-1 bg-[var(--border)]" />
      {label}
      <div className="h-px flex-1 bg-[var(--border)]" />
    </div>
  );
}

/** Inline link of the entry screens, 44 px tall to tap. */
export function AuthLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link href={href} className="inline-flex min-h-11 items-center font-semibold text-[var(--accent)] hover:text-[var(--accent-hover)]">
      {children}
    </Link>
  );
}
