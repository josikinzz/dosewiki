import * as React from "react"
import { Slot } from "@radix-ui/react-slot"
import { cva, type VariantProps } from "class-variance-authority"

import { cn } from "@/lib/utils"

const buttonVariants = cva(
  "theme-button theme-focus-ring inline-flex items-center justify-center gap-2 whitespace-nowrap text-sm font-medium transition duration-base ease-out active:translate-y-px disabled:pointer-events-none disabled:opacity-50 motion-reduce:transition-none motion-reduce:active:translate-y-0 [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        default:
          "theme-button-boxed rounded-control border border-[var(--theme-frosted-panel-border)] [background:var(--theme-frosted-control-bg)] text-[var(--theme-accent-strong)] hover:border-[var(--theme-frosted-control-hover-border)] hover:[background:var(--theme-frosted-control-hover-bg)]",
        accent:
          "rounded-control border border-transparent theme-cta-accent",
        secondary:
          "theme-button-boxed theme-frosted-control theme-frosted-control-hover rounded-control border border-[var(--theme-border-subtle)] text-[var(--theme-text-secondary)] hover:text-[var(--theme-text-primary)]",
        ghost:
          "rounded-control text-[var(--theme-text-muted)] hover:text-[var(--theme-text-primary)] hover:bg-[var(--theme-surface-muted)]",
        destructive:
          "rounded-control border border-[color:var(--theme-danger-border)] bg-[color:var(--theme-danger-bg)] text-[color:var(--theme-danger-text)] hover:border-[color:var(--theme-danger-border-strong)] hover:bg-[color:var(--theme-danger-bg-strong)]",
        ghostDestructive:
          "rounded-control border border-transparent bg-transparent text-[color:var(--theme-danger-text)] hover:bg-[color:var(--theme-danger-bg)] hover:text-[color:var(--theme-danger-text-strong)]",
        success:
          "rounded-control border border-[color:var(--theme-success-border)] bg-[color:var(--theme-success-bg)] text-[color:var(--theme-success-text)] hover:border-[color:var(--theme-success-border-strong)] hover:bg-[color:var(--theme-success-bg-strong)] hover:text-[color:var(--theme-success-text-strong)]",
        outline:
          "theme-button-boxed rounded-control border border-[var(--theme-border-subtle)] bg-transparent text-[var(--theme-text-secondary)] hover:bg-[var(--theme-surface-muted)]",
        link:
          "text-[var(--theme-accent-strong)] underline-offset-4 hover:text-[var(--theme-accent)] hover:underline",
        row:
          "w-full justify-start rounded-control text-start text-[var(--theme-text-secondary)] hover:bg-[var(--theme-surface-muted)] hover:text-[var(--theme-accent-strong)]",
        warning:
          "rounded-control bg-[color:var(--theme-warning-bg)] text-[color:var(--theme-warning-text)] hover:bg-[color:var(--theme-warning-bg-strong)]",
      },
      size: {
        default: "h-10 px-4 [@media(pointer:coarse)]:min-h-11",
        sm: "h-8 px-3 text-sm [@media(pointer:coarse)]:h-auto [@media(pointer:coarse)]:min-h-11",
        lg: "h-11 px-6",
        icon: "size-10 [@media(pointer:coarse)]:size-11",
        pill: "h-8 px-3.5 text-sm [@media(pointer:coarse)]:h-auto [@media(pointer:coarse)]:min-h-11",
        pillLg: "h-11 rounded-full px-5 font-semibold",
        quiet: "h-8 gap-1.5 px-3 text-xs [&_svg]:size-3.5 [@media(pointer:coarse)]:h-auto [@media(pointer:coarse)]:min-h-11",
        xs: "h-7 px-2.5 text-xs [@media(pointer:coarse)]:h-auto [@media(pointer:coarse)]:min-h-11",
        chip: "h-7 px-3 text-xs [@media(pointer:coarse)]:h-auto [@media(pointer:coarse)]:min-h-11",
        chipXs: "h-6 px-2.5 type-chip-label",
        listItem: "px-3 py-2 text-sm",
        iconInline: "h-auto w-auto p-1.5",
        auto: "h-auto w-auto",
      },
      shape: {
        control: "",
        pill: "rounded-full",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
)

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean
  /** The one selected look, shared with Toggle and Tabs. Pair it with aria-pressed or aria-current. */
  selected?: boolean
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, shape, selected = false, asChild = false, ...props }, ref) => {
    const Comp = asChild ? Slot : "button"
    return (
      <Comp
        data-selected={selected || undefined}
        className={cn(buttonVariants({ variant: selected && variant === "accent" ? "outline" : variant, size, shape, className }))}
        ref={ref}
        {...props}
      />
    )
  }
)
Button.displayName = "Button"

export { Button, buttonVariants }
