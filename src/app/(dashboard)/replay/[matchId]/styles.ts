/** Class names shared by the replay screen's parts. */
export const focusRing = "focus-visible:shadow-[0_0_0_3px_var(--accent-glow)] focus-visible:outline-none";
export const iconButton = `flex h-10 w-10 shrink-0 max-lg:h-11 items-center justify-center rounded-lg text-[var(--text-secondary)] transition-colors hover:bg-[var(--surface-2)] hover:text-[var(--text-primary)] disabled:opacity-40 ${focusRing}`;

export const sideText = { CT: "text-[var(--ct-blue)]", T: "text-[var(--t-gold)]" } as const;
export const sideFill = { CT: "bg-[var(--ct-blue)]", T: "bg-[var(--t-gold)]" } as const;
export const severityFill = { high: "bg-[var(--mistake)]", medium: "bg-[var(--warning)]", low: "bg-[var(--accent)]" } as const;
