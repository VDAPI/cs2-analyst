"use client";

import { useId, useState, type InputHTMLAttributes } from "react";
import { Eye, EyeOff } from "lucide-react";
import { Input } from "@/components/ui";
import { cn } from "@/lib/utils/cn";
import { useT } from "@/lib/i18n/client";

interface FieldProps extends Omit<InputHTMLAttributes<HTMLInputElement>, "id"> {
  label: string;
  /** Shown under the field, which turns red. */
  error?: React.ReactNode;
  /** An (i) beside the label. */
  info?: React.ReactNode;
  /** Hide the label (the card's title already says it). */
  bare?: boolean;
}

export function Field({ label, info, error, bare, className, type, ...props }: FieldProps) {
  const t = useT();
  const id = useId();
  const [shown, setShown] = useState(false);
  const password = type === "password";
  const Icon = shown ? EyeOff : Eye;
  return (
    <div className="min-w-0">
      <div className={cn(!bare && "mb-1 flex items-center gap-1")}>
        <label htmlFor={id} className={bare ? "sr-only" : "block text-[13px] font-medium text-[var(--text-secondary)]"}>
          {label}
        </label>
        {info}
      </div>
      <div className="relative">
        <Input
          id={id}
          type={password && shown ? "text" : type}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-error` : undefined}
          className={cn("min-h-11", password && "pr-12", error && "border-[var(--mistake)]", className)}
          {...props}
        />
        {password && (
          <button
            type="button"
            onClick={() => setShown(!shown)}
            aria-label={shown ? t("auth.hidePassword") : t("auth.showPassword")}
            className="absolute right-0 top-0 grid h-11 w-11 place-items-center rounded-lg text-[var(--text-tertiary)] hover:text-[var(--text-primary)] focus-visible:text-[var(--accent)]"
          >
            <Icon className="h-[17px] w-[17px]" aria-hidden />
          </button>
        )}
      </div>
      {error && (
        <div id={`${id}-error`} role="alert" className="mt-1 text-[13px] text-[var(--mistake)]">
          {error}
        </div>
      )}
    </div>
  );
}

/** An error of the whole form, under its button. */
export function FormError({ children }: { children: React.ReactNode }) {
  if (!children) return null;
  return (
    <p role="alert" className="text-center text-[13px] text-[var(--mistake)]">
      {children}
    </p>
  );
}
