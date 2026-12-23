"use client";

import { forwardRef, type InputHTMLAttributes } from "react";
import { Check } from "lucide-react";
import { cn } from "@/lib/utils/cn";

export interface CheckboxProps extends Omit<InputHTMLAttributes<HTMLInputElement>, "type"> {
  label?: React.ReactNode;
}

/** 20px checkbox with a lime fill when checked (match selection, S7). */
export const Checkbox = forwardRef<HTMLInputElement, CheckboxProps>(
  ({ className, label, id, disabled, ...props }, ref) => {
    return (
      <label
        htmlFor={id}
        className={cn(
          "inline-flex cursor-pointer select-none items-center gap-2.5 text-sm text-[var(--text-secondary)] max-md:min-h-11 pointer-coarse:min-h-11",
          disabled && "cursor-not-allowed text-[var(--text-tertiary)]",
          className
        )}
      >
        <span className="relative inline-flex h-5 w-5 shrink-0">
          <input
            ref={ref}
            id={id}
            type="checkbox"
            disabled={disabled}
            className="peer h-5 w-5 cursor-pointer appearance-none rounded-sm border border-[var(--text-tertiary)] bg-[var(--surface-2)] transition-colors duration-150 checked:border-[var(--accent-2)] checked:bg-[var(--accent-2)] hover:border-[var(--accent)] disabled:cursor-not-allowed disabled:border-[var(--border-hover)] disabled:bg-[var(--surface-3)] disabled:checked:border-[var(--text-tertiary)] disabled:checked:bg-[var(--text-tertiary)]"
            {...props}
          />
          <Check
            aria-hidden
            strokeWidth={3}
            className="pointer-events-none absolute inset-0 m-auto h-3.5 w-3.5 text-[var(--on-accent)] opacity-0 peer-checked:opacity-100"
          />
        </span>
        {label}
      </label>
    );
  }
);
Checkbox.displayName = "Checkbox";
