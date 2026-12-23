import { type ButtonHTMLAttributes, forwardRef } from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils/cn";

export const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-md text-sm font-semibold transition-colors duration-150 ease-out disabled:pointer-events-none disabled:border-transparent disabled:bg-[var(--surface-3)] disabled:text-[var(--text-tertiary)] max-md:min-h-11 pointer-coarse:min-h-11",
  {
    variants: {
      variant: {
        /** Lime — the one main call to action of a screen. */
        cta:
          "bg-[var(--accent-2)] text-[var(--on-accent)] hover:bg-[var(--accent-2-hover)]",
        /** Violet — every other main action. */
        primary:
          "bg-[var(--accent)] text-[var(--on-accent)] hover:bg-[var(--accent-hover)] active:bg-[var(--accent-active)]",
        secondary:
          "border border-[var(--border-hover)] text-[var(--text-secondary)] hover:bg-[var(--surface-3)] hover:text-[var(--text-primary)]",
        ghost:
          "text-[var(--text-secondary)] hover:bg-[var(--surface-3)] hover:text-[var(--text-primary)]",
        danger:
          "border border-[var(--mistake-muted)] text-[var(--mistake)] hover:bg-[var(--mistake-muted)]",
      },
      size: {
        sm: "h-8 px-3 text-[13px]",
        md: "h-9 px-4",
        lg: "h-11 px-6",
        icon: "h-9 w-9 max-md:min-w-11 pointer-coarse:min-w-11",
      },
    },
    defaultVariants: {
      variant: "primary",
      size: "md",
    },
  }
);

export interface ButtonProps
  extends ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, ...props }, ref) => {
    return (
      <button
        className={cn(buttonVariants({ variant, size, className }))}
        ref={ref}
        {...props}
      />
    );
  }
);
Button.displayName = "Button";
