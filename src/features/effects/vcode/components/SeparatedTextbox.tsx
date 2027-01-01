import { PropsWithChildren } from "react";

interface SeparatedTextboxProps {
  leftHeader?: string;
  rightHeader?: string;
}

const titleClassName = "vcode-box-title theme-accent-heading text-base sm:text-lg";

export function SeparatedTextbox({
  leftHeader,
  rightHeader,
  children,
}: PropsWithChildren<SeparatedTextboxProps>) {
  return (
    <div className="my-10">
      {(leftHeader || rightHeader) && (
        <div className="mb-4">
          <h3 className="not-prose mt-0 mb-2.5 flex flex-wrap items-baseline gap-x-3">
            {leftHeader && <span className={titleClassName}>{leftHeader}</span>}
            {leftHeader && rightHeader && (
              <span className="theme-text-faint text-xs font-medium uppercase tracking-wider">vs</span>
            )}
            {rightHeader && <span className={titleClassName}>{rightHeader}</span>}
          </h3>
          <div className="theme-horizontal-divider h-px" />
        </div>
      )}
      <div className="effect-vcode-card-body type-supporting-copy theme-text-secondary">
        {children}
      </div>
    </div>
  );
}
