import { cn } from "@/lib/utils";

interface ChangelogDiffProps {
  markdown: string;
  id: string;
  keyPrefix: string;
  className?: string;
}

export function ChangelogDiff({ markdown, id, keyPrefix, className }: ChangelogDiffProps) {
  const text = markdown.trim();
  // Older entries hold a sentence about the edit instead of the lines it changed.
  if (!/^(?:[+-]|@@)/m.test(text)) {
    return (
      <p id={id} className={cn("theme-text-secondary whitespace-pre-line text-sm leading-relaxed", className)}>
        {text}
      </p>
    );
  }

  return (
    <div id={id} className={cn("overflow-x-auto", className)}>
      <pre className="font-mono text-xs leading-relaxed" aria-label="Diff of changed lines">
        <code>
          {markdown.split("\n").map((line, index) => {
            const isAdded = line.startsWith("+");
            const isRemoved = line.startsWith("-");
            const isHunk = line.startsWith("@@");
            const lineClass = isHunk
              ? "text-[color:var(--theme-semantic-info-badge-text)]"
              : isAdded
                ? "bg-[color:var(--editor-code-line-add-bg)] text-[color:var(--editor-code-line-add-text)]"
                : isRemoved
                  ? "bg-[color:var(--editor-code-line-remove-bg)] text-[color:var(--editor-code-line-remove-text)]"
                  : "theme-text-muted";

            return (
              <div
                key={`${keyPrefix}-line-${index}`}
                className={`${lineClass} ${isAdded || isRemoved ? "rounded-chip px-2" : ""}`}
              >
                {isAdded ? <span className="sr-only">Added: </span> : null}
                {isRemoved ? <span className="sr-only">Removed: </span> : null}
                {line.trim().length > 0 ? line : "\u00A0"}
              </div>
            );
          })}
        </code>
      </pre>
    </div>
  );
}
