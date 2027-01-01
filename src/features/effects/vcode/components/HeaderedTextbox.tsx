import { PropsWithChildren } from "react";

import { Surface } from "@/components/ui/surface";
import { cn } from "@/lib/utils";

export type HeaderedTextboxPresentation = "card" | "section";

interface HeaderedTextboxProps {
  id?: string;
  label?: string;
  header?: string;
  labelBackground?: string;
  headerBackground?: string;
  presentation?: HeaderedTextboxPresentation;
  headingLevel?: 2 | 3;
}

const NEUTRAL_LABEL = { text: "theme-accent-emphasis", dot: "bg-[var(--theme-accent-strong)]" };
const LEVEL_LABELS = [
  NEUTRAL_LABEL,
  { text: "text-[color:var(--theme-semantic-success-badge-text)]", dot: "bg-[color:var(--theme-semantic-success-badge-text)]" },
  { text: "text-[color:var(--theme-semantic-info-badge-text)]", dot: "bg-[color:var(--theme-semantic-info-badge-text)]" },
  { text: "text-[color:var(--theme-semantic-caution-badge-text)]", dot: "bg-[color:var(--theme-semantic-caution-badge-text)]" },
  { text: "text-[color:var(--theme-semantic-unsafe-badge-text)]", dot: "bg-[color:var(--theme-semantic-unsafe-badge-text)]" },
  { text: "text-[color:var(--theme-semantic-danger-badge-text)]", dot: "bg-[color:var(--theme-semantic-danger-badge-text)]" },
];

/** Only a real "Level N" carries severity. Techniques, stages and categories are just numbered. */
function labelColors(label: string) {
  const level = /^\s*level\s*(\d+)/i.exec(label)?.[1];
  return level ? LEVEL_LABELS[Math.min(Number(level), LEVEL_LABELS.length - 1)] : NEUTRAL_LABEL;
}

function BoxLabel({ label }: { label: string }) {
  const colors = labelColors(label);
  return (
    <span className="inline-flex shrink-0 items-center gap-2.5 whitespace-nowrap">
      <span className={`h-2 w-2 shrink-0 rounded-full ${colors.dot}`} />
      <span className={`text-xs font-semibold uppercase tracking-[0.16em] ${colors.text}`}>{label}</span>
    </span>
  );
}

export function HeaderedTextbox({
  id,
  label,
  header,
  presentation = "card",
  headingLevel = 3,
  children,
}: PropsWithChildren<HeaderedTextboxProps>) {
  if (presentation === "section") {
    const Heading = headingLevel === 2 ? "h2" : "h3";
    return (
      <section id={id} className={cn("my-8", id && "scroll-mt-24")}>
        {(label || header) && (
          <Heading className="not-prose mb-4 flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
            {label && <BoxLabel label={label} />}
            {header && (
              <span className="vcode-box-title theme-text-primary text-xl">{header}</span>
            )}
          </Heading>
        )}
        <div className="type-supporting-copy theme-text-secondary space-y-5">{children}</div>
      </section>
    );
  }

  return (
    <Surface
      id={id}
      variant="effectPanel"
      padding="md"
      radius="lg"
      className={cn("my-5 sm:p-6", id ? "scroll-mt-24" : undefined)}
    >
      {(label || header) && (
        <div className="mb-3 flex items-baseline gap-2.5">
          {label && <BoxLabel label={label} />}
          {header && (
            <span className="theme-text-primary text-base font-semibold">{header}</span>
          )}
        </div>
      )}
      <div className="effect-vcode-card-body type-supporting-copy theme-text-secondary">
        {children}
      </div>
    </Surface>
  );
}
