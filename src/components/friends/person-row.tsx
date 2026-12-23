import { ChevronDown } from "lucide-react";
import { UserAvatar } from "@/components/ui";
import { cn } from "@/lib/utils/cn";

/** Avatar, name, one short line and the buttons. */
export function PersonRow({ person, note, children }: { person: { name: string; image: string | null }; note?: React.ReactNode; children?: React.ReactNode }) {
  return (
    <li className="flex min-h-13 items-center gap-2.5 border-t border-[var(--divider)] px-3 py-1.5 first:border-t-0 sm:px-5">
      <UserAvatar name={person.name} image={person.image} size="sm" />
      <span className="min-w-0 flex-1 leading-tight">
        <span className="block truncate text-sm font-semibold text-[var(--text-primary)]" title={person.name}>
          {person.name}
        </span>
        {note && <span className="block truncate text-xs text-[var(--text-tertiary)]">{note}</span>}
      </span>
      {children}
    </li>
  );
}

/** A folded list at the bottom of a panel: one line with a chevron. */
export function Fold({ label, open, className, children }: { label: React.ReactNode; open?: boolean; className?: string; children: React.ReactNode }) {
  return (
    <details className={cn("group border-t border-[var(--divider)]", className)} open={open}>
      <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 px-3 text-sm font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)] focus-visible:shadow-[inset_0_0_0_2px_var(--accent-glow)] focus-visible:outline-none sm:px-5 [&::-webkit-details-marker]:hidden">
        {label}
        <ChevronDown className="ml-auto h-4 w-4 shrink-0 text-[var(--text-tertiary)] transition-transform group-open:rotate-180" aria-hidden />
      </summary>
      <ul className="border-t border-[var(--divider)]">{children}</ul>
    </details>
  );
}

export function Count({ children }: { children: React.ReactNode }) {
  return <span className="font-mono text-[13px] text-[var(--text-tertiary)]">{children}</span>;
}
