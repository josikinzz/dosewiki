import type { ReactNode } from "react";
import { ProseLink } from "@/components/common/ProseLink";
import { isolateLatinNames } from "@/components/i18n/bidi";
import { cn } from "@/lib/utils";
import { englishFallbackAttributes, localizedProseLocale } from "@server/translation/englishFallback";
import { splitReportParagraphs } from "../domain/tripReportIndex";

const REPORT_PROSE_CLASS =
  "theme-text-secondary whitespace-pre-line text-pretty leading-[1.68] tracking-[var(--type-tracking-body)] [overflow-wrap:anywhere]";

// [label](url), a bare url, **strong** and *emphasis*. Everything else an author typed stays literal.
const INLINE_MARKUP =
  /\[([^\]\n]+)\]\((https?:\/\/(?:[^\s()]|\([^\s()]*\))+)\)|(https?:\/\/(?:[^\s<>()]|\([^\s<>()]*\))*(?:\([^\s<>()]*\)|[^\s<>().,;:!?'"”’\]*]))|(?<![\w*])\*\*(?=\S)([^*]+)(?<=\S)\*\*(?![\w*])|(?<![\w*])\*(?=\S)([^*]+)(?<=\S)\*(?![\w*])/g;

function renderInline(text: string): ReactNode[] {
  const locale = localizedProseLocale();
  const nodes: ReactNode[] = [];
  let end = 0;
  for (const match of text.matchAll(INLINE_MARKUP)) {
    const [source, label, labelledUrl, bareUrl, strong, emphasis] = match;
    nodes.push(isolateLatinNames(locale, text.slice(end, match.index)));
    end = match.index + source.length;
    if (labelledUrl || bareUrl) {
      nodes.push(
        <ProseLink key={match.index} href={labelledUrl ?? bareUrl} rel="noopener noreferrer nofollow ugc">
          {label ?? bareUrl}
        </ProseLink>,
      );
    } else if (strong) {
      nodes.push(<strong key={match.index}>{renderInline(strong)}</strong>);
    } else {
      nodes.push(<em key={match.index}>{renderInline(emphasis)}</em>);
    }
  }
  nodes.push(isolateLatinNames(locale, text.slice(end)));
  return nodes;
}

const SHORT_LINE = 160;
const FACT_LINE = /^[A-Z][\p{L}\d /]{0,24}(?::\s*\S|-\s*[\d~])/u;
const FACT_HEADING = /^[A-Z][\p{L}\d /]{0,24}:$/u;
const DOSE_LINE = /^(?:[(~.-]\s*)*T?\d/;

/** The run of "Age: 26" and dose lines that opens many reports. Null when there is no such run. */
function openingFacts(paragraphs: readonly string[]): { start: number; end: number } | null {
  const isShort = (line: string | undefined, pattern: RegExp) =>
    line !== undefined && line.length <= SHORT_LINE && pattern.test(line);
  const isFact = (index: number) =>
    isShort(paragraphs[index], FACT_LINE) ||
    (isShort(paragraphs[index], FACT_HEADING) && isShort(paragraphs[index + 1], DOSE_LINE));

  const start = [0, 1, 2].find(isFact);
  if (start === undefined) return null;
  let end = start + 1;
  while (isFact(end) || isShort(paragraphs[end], DOSE_LINE)) end += 1;
  return end - start >= 3 ? { start, end } : null;
}

export function ReportProse({ content, className }: { content: string; className?: string }) {
  const paragraphs = splitReportParagraphs(content);
  const facts = openingFacts(paragraphs);
  const renderParagraph = (paragraph: string, index: number) => (
    <p key={index} className={REPORT_PROSE_CLASS}>
      {renderInline(paragraph)}
    </p>
  );

  return (
    <div {...englishFallbackAttributes(content)} data-report-prose className={cn("flex flex-col gap-[0.9em]", className)}>
      {facts ? (
        <>
          {paragraphs.slice(0, facts.start).map(renderParagraph)}
          <div className="flex flex-col gap-[0.25em]">
            {paragraphs.slice(facts.start, facts.end).map(renderParagraph)}
          </div>
          {paragraphs.slice(facts.end).map(renderParagraph)}
        </>
      ) : paragraphs.map(renderParagraph)}
    </div>
  );
}
