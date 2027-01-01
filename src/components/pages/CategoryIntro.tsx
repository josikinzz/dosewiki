/// <reference lib="es2022.intl" />
import type { ReactNode } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import {
  type CategoryTabContent,
  hasCategoryTabContent,
} from "../../data/categoryTabContent";
import {
  SubstanceIntroDetails,
  type SubstanceIntroExtraBlock,
} from "./SubstanceIntroDetails";
import { getRequestLocale, t } from "@/i18n/server";
import { curlyQuotes } from "@/utils/proseTypography";
import { CategoryIntroFrame } from "./CategoryIntroFrame";

const INTRO_PARAGRAPH_CLASS =
  "theme-text-secondary text-base leading-[1.62] sm:text-base sm:leading-[1.66] first:mt-0";

const introComponents = {
  p: ({ node: _node, ...props }: { node?: unknown }) => (
    <p className={INTRO_PARAGRAPH_CLASS} {...props} />
  ),
  strong: ({ node: _node, ...props }: { node?: unknown }) => (
    <strong className="theme-accent-emphasis font-semibold" {...props} />
  ),
  em: ({ node: _node, ...props }: { node?: unknown }) => (
    <em className="theme-text-faint italic" {...props} />
  ),
  a: ({ node: _node, ...props }: { node?: unknown; children?: ReactNode }) => {
    const { children, ...rest } = props;
    return (
      <a
        className="theme-profile-markdown-link font-medium transition hover:underline hover:underline-offset-2"
        target="_blank"
        rel="noopener noreferrer"
        {...rest}
      >
        {children}
      </a>
    );
  },
};

const inlineIntroComponents = {
  ...introComponents,
  p: ({ node: _node, children }: { node?: unknown; children?: ReactNode }) => (
    <>{children}</>
  ),
};

interface CategoryIntroProps {
  content: CategoryTabContent | undefined;
  activeTab: string;
  showDivider?: boolean;
  compact?: boolean;
}

function introductionMarkdown(text: string) {
  return (
    <ReactMarkdown remarkPlugins={[remarkGfm]} components={introComponents}>
      {text}
    </ReactMarkdown>
  );
}

function inlineIntroductionMarkdown(text: string) {
  return (
    <ReactMarkdown remarkPlugins={[remarkGfm]} components={inlineIntroComponents}>
      {text}
    </ReactMarkdown>
  );
}

const BLOCK_MARKDOWN_PATTERN = /^(?:[-*+]\s|\d+\.\s|>|#{1,6}\s|```|~~~|\|)/;

function isBlockMarkdown(paragraph: string) {
  return BLOCK_MARKDOWN_PATTERN.test(paragraph.trimStart());
}

function hasOddMatches(pattern: RegExp, text: string) {
  return (text.match(pattern)?.length ?? 0) % 2 !== 0;
}

function crossesInlineMarkdownBoundary(lead: string, rest: string) {
  const trimmedRest = rest.trimStart();
  if (/\]\([^)]*$/.test(lead)) return true;
  if (lead.trimEnd().endsWith("]") && trimmedRest.startsWith("(")) return true;
  if ((lead.match(/\[/g)?.length ?? 0) !== (lead.match(/\]/g)?.length ?? 0)) return true;
  if ((lead.match(/</g)?.length ?? 0) !== (lead.match(/>/g)?.length ?? 0)) return true;

  const withoutLinkUrls = lead.replace(/\]\([^)]*\)/g, "]");
  if (hasOddMatches(/`/g, withoutLinkUrls)) return true;

  if (hasOddMatches(/\*\*\*/g, withoutLinkUrls)) return true;
  const withoutTripleStars = withoutLinkUrls.replace(/\*\*\*/g, "");
  if (hasOddMatches(/\*\*/g, withoutTripleStars)) return true;
  const withoutDoubleStars = withoutTripleStars.replace(/\*\*/g, "");
  if (hasOddMatches(/\*/g, withoutDoubleStars)) return true;

  const withoutIntrawordUnderscores = withoutLinkUrls.replace(/(?<=\w)_(?=\w)/g, "");
  if (hasOddMatches(/___/g, withoutIntrawordUnderscores)) return true;
  const withoutTripleUnderscores = withoutIntrawordUnderscores.replace(/___/g, "");
  if (hasOddMatches(/__/g, withoutTripleUnderscores)) return true;
  const withoutDoubleUnderscores = withoutTripleUnderscores.replace(/__/g, "");
  if (hasOddMatches(/_/g, withoutDoubleUnderscores)) return true;

  return false;
}

function splitDefinition(text: string) {
  const normalized = text.replace(/\r\n?/g, "\n").trim();
  if (!normalized) {
    return { lead: "", continuation: "", extraParagraphs: [] as string[], isBlockLead: false };
  }

  const paragraphs = normalized
    .split(/\n\s*\n+/)
    .map((paragraph) => paragraph.trim())
    .filter(Boolean);
  const [firstParagraph = "", ...extraParagraphs] = paragraphs;

  if (isBlockMarkdown(firstParagraph)) {
    return { lead: firstParagraph, continuation: "", extraParagraphs, isBlockLead: true };
  }

  const first = new Intl.Segmenter(getRequestLocale(), { granularity: "sentence" })
    .segment(firstParagraph)
    .containing(0);
  const rawLead = first?.segment ?? firstParagraph;
  const rawContinuation = firstParagraph.slice(rawLead.length);

  // Leave complex Markdown intact when the first sentence crosses a formatting boundary.
  if (crossesInlineMarkdownBoundary(rawLead, rawContinuation)) {
    return { lead: firstParagraph, continuation: "", extraParagraphs, isBlockLead: false };
  }

  return {
    lead: rawLead.trim(),
    continuation: rawContinuation.trim(),
    extraParagraphs,
    isBlockLead: false,
  };
}

const proofread = (text: string) => (getRequestLocale() === "en" ? curlyQuotes(text) : text);

export function CategoryIntro({ content, activeTab, showDivider = true, compact }: CategoryIntroProps) {
  if (!hasCategoryTabContent(content)) return null;
  if (compact) {
    const definition = proofread(content.definition?.trim() ?? "");
    const { lead, continuation, extraParagraphs, isBlockLead } = splitDefinition(definition);
    const extraBlocks: SubstanceIntroExtraBlock[] = [
      ...extraParagraphs.map((paragraph) => {
        const isBlock = isBlockMarkdown(paragraph);
        return {
          content: isBlock
            ? introductionMarkdown(paragraph)
            : inlineIntroductionMarkdown(paragraph),
          isBlock,
        };
      }),
      ...(lead && activeTab === "super:hallucinogens"
        ? [{ content: t("This index also lists atypical hallucinogens.") }]
        : []),
    ];
    const hasDetails = Boolean(lead && (continuation || extraBlocks.length > 0));

    return (
      <div className="substance-intro mx-auto max-w-[72ch]">
        {isBlockLead ? (
          <>
            {introductionMarkdown(definition)}
            {activeTab === "super:hallucinogens" && (
              <p className={`${INTRO_PARAGRAPH_CLASS} mt-2`}>
                {t("This index also lists atypical hallucinogens.")}
              </p>
            )}
          </>
        ) : hasDetails ? (
          <SubstanceIntroDetails
            key={activeTab}
            lead={inlineIntroductionMarkdown(lead)}
            continuation={continuation ? inlineIntroductionMarkdown(continuation) : undefined}
            extraParagraphs={extraBlocks}
            paragraphClassName={INTRO_PARAGRAPH_CLASS}
          />
        ) : lead ? (
          <p className={INTRO_PARAGRAPH_CLASS}>{inlineIntroductionMarkdown(lead)}</p>
        ) : null}
        {content.warning?.trim() && (
          <div role="note" className="theme-interaction-caution mt-2 rounded-card px-4 py-3 text-start">
            {introductionMarkdown(proofread(content.warning))}
          </div>
        )}
      </div>
    );
  }

  if (!content.definition) return null;
  return (
    <CategoryIntroFrame activeTab={activeTab} showDivider={showDivider}>
      {introductionMarkdown(proofread(content.definition))}
    </CategoryIntroFrame>
  );
}
