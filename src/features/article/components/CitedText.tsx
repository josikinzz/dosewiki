import type { ComponentPropsWithoutRef, ReactNode } from "react";
import type { SubstanceArticle } from "@/schema";
import { isolateLatinNames } from "@/components/i18n/bidi";
import { msg } from "@/i18n/messages";
import { CITATION_MARKER_PATTERN } from "@/lib/citations/citationTokens";
import { getArticleCitationModel } from "@/lib/citations/referenceModel";
import { cn } from "@/lib/utils";
import { formatNumericRanges } from "@/utils/factFormat";
import { englishFallbackAttributes, localizedProseLocale } from "@server/translation/englishFallback";
import { CitationNeededMarker, CitationSup, type CitationLink } from "./CitationMarks";

export { CitationNeededMarker, CitationSup } from "./CitationMarks";
export type { CitationLink } from "./CitationMarks";

function renderCitationSup(citations: CitationLink[], key: string) {
  return <CitationSup key={key} citations={citations} />;
}

type InlineCitationToken = {
  gap: string;
  kind: "cite" | "needed";
  ordinal: number;
  link?: CitationLink;
  visible?: boolean;
};

export function renderCitedText(text: string, article: SubstanceArticle): ReactNode[] {
  const numbering = getArticleCitationModel(article);
  const tokens: InlineCitationToken[] = [];
  let cursor = 0;
  let citeOrdinal = 0;
  let neededOrdinal = 0;

  for (const match of text.matchAll(CITATION_MARKER_PATTERN)) {
    const index = match.index ?? 0;
    const gap = text.slice(cursor, index);
    if (match[1] === undefined) {
      tokens.push({ gap, kind: "needed", ordinal: neededOrdinal++ });
    } else {
      const number = numbering.numbersById.get(match[1]);
      const reference = numbering.numberedReferencesById.get(match[1]);
      tokens.push({
        gap,
        kind: "cite",
        ordinal: citeOrdinal,
        link:
          number && reference
            ? {
                accessibleLabel: msg("Citation {{number}}"),
                href: `#${reference.anchorId}`,
                label: String(number),
                markerOrdinal: citeOrdinal,
                referenceId: match[1],
              }
            : undefined,
      });
      citeOrdinal += 1;
    }
    cursor = index + match[0].length;
  }

  const clusterIds: number[] = [];
  const clustersWithResolvedCite = new Set<number>();
  let clusterId = -1;
  tokens.forEach((token, index) => {
    if (index === 0 || token.gap.trim() !== "") clusterId += 1;
    clusterIds.push(clusterId);
    if (token.kind === "cite" && token.link) clustersWithResolvedCite.add(clusterId);
  });

  let flaggedSinceResolvedCite = false;
  tokens.forEach((token, index) => {
    if (token.kind === "cite") {
      if (token.link) flaggedSinceResolvedCite = false;
      return;
    }
    token.visible =
      !clustersWithResolvedCite.has(clusterIds[index]) && !flaggedSinceResolvedCite;
    if (token.visible) flaggedSinceResolvedCite = true;
  });

  const nodes: ReactNode[] = [];
  const adjacent: CitationLink[] = [];
  let pending = "";

  const flushAdjacent = () => {
    if (adjacent.length === 0) return;
    nodes.push(renderCitationSup([...adjacent], `cite-${nodes.length}`));
    adjacent.length = 0;
  };

  const flushPending = () => {
    if (pending === "") return;
    flushAdjacent();
    nodes.push(pending.replace(/\s+$/, ""));
    pending = "";
  };

  for (const token of tokens) {
    if (token.kind === "cite") {
      pending += token.gap;
      flushPending();
      if (token.link) adjacent.push(token.link);
      continue;
    }
    if (!token.visible) {
      pending += token.gap.replace(/\s+$/, "");
      continue;
    }
    pending += token.gap;
    flushPending();
    flushAdjacent();
    nodes.push(
      <CitationNeededMarker
        key={`citation-needed-${nodes.length}`}
        markerOrdinal={token.ordinal}
      />,
    );
  }

  pending += text.slice(cursor);
  flushAdjacent();
  if (pending !== "") nodes.push(pending);
  const locale = localizedProseLocale();
  return nodes.map((node) => (typeof node === "string" ? isolateLatinNames(locale, node) : node));
}

export function CitedText({ text, article }: { text: string; article: SubstanceArticle }) {
  const fallback = englishFallbackAttributes(text);
  const nodes = renderCitedText(text, article);
  return fallback ? <span {...fallback}>{nodes}</span> : <>{nodes}</>;
}

/** A dose, duration or tolerance value. Its plain number ranges get an en dash; citation ids do not. */
export function CitedValue({ text, article }: { text: string; article: SubstanceArticle }) {
  const fallback = englishFallbackAttributes(text);
  const nodes = renderCitedText(text, article).map((node) =>
    typeof node === "string" ? formatNumericRanges(node) : node,
  );
  return fallback ? <span {...fallback}>{nodes}</span> : <>{nodes}</>;
}

export type ArticleTextProps = Omit<
  ComponentPropsWithoutRef<"p">,
  "children"
> & {
  article?: SubstanceArticle;
  as?: "p" | "span" | "div";
  children?: ReactNode;
  cited?: boolean;
  text?: string | null;
  tone?: "body" | "faint";
};

const articleTextToneClasses = {
  body: "theme-text-secondary",
  faint: "theme-text-faint",
} satisfies Record<NonNullable<ArticleTextProps["tone"]>, string>;

export function ArticleText({
  article,
  as = "p",
  children,
  cited = true,
  className,
  text,
  tone = "body",
  ...props
}: ArticleTextProps) {
  const Component = as;
  const content =
    typeof text === "string"
      ? cited && article
        ? renderCitedText(text, article)
        : text
      : children;

  const fallback = typeof text === "string" ? englishFallbackAttributes(text) : null;

  return (
    <Component
      {...fallback}
      className={cn(
        "text-sm leading-relaxed",
        articleTextToneClasses[tone],
        className,
      )}
      {...props}
    >
      {content}
    </Component>
  );
}

export function CitationMarker({
  article,
  referenceIds,
}: {
  article: SubstanceArticle;
  referenceIds?: string[] | null;
}) {
  if (!referenceIds || referenceIds.length === 0) {
    return null;
  }

  const numbering = getArticleCitationModel(article);
  const citations = referenceIds.flatMap((referenceId) => {
    const number = numbering.numbersById.get(referenceId);
    const reference = numbering.referencesById.get(referenceId);
    if (!number || !reference) return [];

    return [{
      accessibleLabel: msg("Citation {{number}}"),
      href: `#ref-${reference.id}`,
      label: String(number),
      referenceId,
    }];
  });
  if (citations.length === 0) return null;

  return renderCitationSup(citations, `marker-${referenceIds.join("-")}`);
}
