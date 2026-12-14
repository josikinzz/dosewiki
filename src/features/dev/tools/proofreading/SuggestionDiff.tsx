import { cn } from "@/lib/utils";
import { wordDiff } from "./proofreadingModel";

export function SuggestionDiff({ before, after, locale, className }: { before: string | null; after: string; locale: string; className?: string }) {
  if (before === null) {
    return <p lang={locale} dir="auto" className={cn("theme-text-primary whitespace-pre-wrap break-words", className)}>{after}</p>;
  }
  return (
    <p lang={locale} dir="auto" className={cn("theme-text-primary whitespace-pre-wrap break-words", className)}>
      {wordDiff(before, after).map((part, index) =>
        part.change === "same" ? (
          <span key={index}>{part.text}</span>
        ) : part.change === "removed" ? (
          <del key={index} className="theme-danger-text rounded-chip bg-[var(--theme-danger-bg)] px-0.5 [&+ins]:ms-1 decoration-[1.5px]" aria-label={`removed: ${part.text}`}>{part.text}</del>
        ) : (
          <ins key={index} className="theme-success-text rounded-chip bg-[var(--theme-success-bg)] px-0.5 font-semibold no-underline" aria-label={`added: ${part.text}`}>{part.text}</ins>
        ),
      )}
    </p>
  );
}
