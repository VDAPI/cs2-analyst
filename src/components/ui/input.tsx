import { forwardRef, type InputHTMLAttributes } from "react";
import { cn } from "@/lib/utils/cn";

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(
  ({ className, ...props }, ref) => {
    return (
      <input
        ref={ref}
        className={cn(
          "h-9 w-full rounded-md border border-[var(--border-hover)] bg-[var(--surface-2)] px-3 py-2 text-base text-[var(--text-primary)] transition-colors duration-150 placeholder:text-[var(--text-tertiary)] focus:border-[var(--accent)] focus:shadow-[0_0_0_1px_var(--accent)] focus:outline-none disabled:border-[var(--border)] disabled:bg-[var(--surface-3)] disabled:text-[var(--text-tertiary)] md:text-sm pointer-coarse:min-h-11",
          className
        )}
        {...props}
      />
    );
  }
);
Input.displayName = "Input";
