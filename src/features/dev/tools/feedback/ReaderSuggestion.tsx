import { ARTICLE_EDITOR_SECTIONS, ARTICLE_SECTION_LABELS } from "@/features/article/articleSections";
import { isLocaleCode } from "@/i18n/localeRegistry.mjs";

// This is untrusted reader feedback, including the version and section line.
// Recognize the display format only. Never turn it into a patch or a decision.
export function suggestionHeader(details: string) {
  if (!details.startsWith("Suggested edit · ")) return null;
  const title = details.split("\n", 1)[0];
  const [, locale, names] = title.split(" · ");
  if (!isLocaleCode(locale) || !names || !/\n\nSource version: [a-f0-9]{64}$/.test(details)) return null;
  const sections = names.split(", ").map((label) => ARTICLE_EDITOR_SECTIONS.find((key) => ARTICLE_SECTION_LABELS[key] === label));
  if (sections.some((section) => !section)) return null;
  return { title, initialSection: locale === "en" && sections.length === 1 ? sections[0] : undefined };
}

function parseChanges(details: string) {
  if (!suggestionHeader(details)) return null;
  const [, ...blocks] = details.split("\n\n");
  const version = blocks.pop();
  const noteIndex = blocks.findIndex((block) => block.startsWith("Reader note: "));
  const note = noteIndex < 0 ? "" : blocks.splice(noteIndex).join("\n\n").slice("Reader note: ".length);
  if (!blocks.length) return null;
  const changes: { field: string; before: string; after: string }[] = [];
  for (const block of blocks) {
    const match = /^([^\n]+)\nOriginal: ([^\n]+)\nSuggested: ([^\n]+)$/.exec(block);
    if (!match) return null;
    try {
      const before: unknown = JSON.parse(match[2]);
      const after: unknown = JSON.parse(match[3]);
      if (typeof before !== "string" || typeof after !== "string") return null;
      changes.push({ field: match[1], before, after });
    } catch {
      return null;
    }
  }
  return { changes, note, version };
}

export function ReaderSuggestion({ details }: { details: string }) {
  const edit = parseChanges(details);
  if (!edit) return <p>{details}</p>;
  return (
    <div className="space-y-4 whitespace-pre-wrap wrap-anywhere">
      {edit.changes.map(({ field, before, after }, index) => (
        <div key={index} className="space-y-2">
          <h4 className="theme-text-secondary text-xs font-semibold">{field}</h4>
          <div className="rounded-control border-s-2 border-[var(--theme-danger-text)] bg-[var(--theme-danger-bg-strong)] px-3 py-2">
            <p className="theme-text-secondary text-xs font-medium">Original</p>
            <p dir="auto">{before || "Empty field"}</p>
          </div>
          <div className="rounded-control border-s-2 border-[var(--theme-success-text)] bg-[var(--theme-success-bg-strong)] px-3 py-2">
            <p className="theme-text-secondary text-xs font-medium">Suggested</p>
            <p dir="auto">{after || "Remove this text"}</p>
          </div>
        </div>
      ))}
      {edit.note && <p dir="auto"><strong>Reader note</strong>{"\n"}{edit.note}</p>}
      <p className="theme-text-muted font-mono text-xs">{edit.version}</p>
    </div>
  );
}
