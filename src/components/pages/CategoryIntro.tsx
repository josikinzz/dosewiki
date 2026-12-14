/// <reference lib="es2022.intl" />
import type { ReactNode } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import {
  type CategoryTabContent,
  hasCategoryTabContent,
} from "../../data/categoryTabContent";
import { SubstanceIntroDetails } from "./SubstanceIntroDetails";
import { getRequestLocale, t } from "@/i18n/server";
import { CategoryIntroFrame } from "./CategoryIntroFrame";

const introComponents = {
  p: ({ node: _node, ...props }: { node?: unknown }) => (
    <p
      className="theme-text-secondary text-pretty text-[0.96875rem] leading-[1.62] sm:text-base sm:leading-[1.66] first:mt-0"
      {...props}
    />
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

function splitDefinition(text: string) {
  const first = new Intl.Segmenter(getRequestLocale(), { granularity: "sentence" }).segment(text).containing(0);
  const lead = first?.segment ?? text;
  // Leave complex Markdown intact when the first sentence crosses a formatting boundary.
  if (/[[\]`<>_]/.test(lead) || (lead.match(/\*/g)?.length ?? 0) % 2) {
    return [text, ""];
  }
  return [lead.trim(), text.slice(lead.length).trim()];
}

export function CategoryIntro({ content, activeTab, showDivider = true, compact }: CategoryIntroProps) {
  if (!hasCategoryTabContent(content)) return null;
  if (compact) {
    const [lead, details] = splitDefinition(content.definition?.trim() ?? "");
    return (
      <div className="substance-intro mx-auto max-w-[72ch] text-pretty">
        {lead && introductionMarkdown(lead)}
        {details && (
          <SubstanceIntroDetails>
            {introductionMarkdown(details)}
            {activeTab === "super:hallucinogens" && (
              <p className="theme-text-secondary mt-2">{t("This index also lists atypical hallucinogens.")}</p>
            )}
          </SubstanceIntroDetails>
        )}
        {content.warning?.trim() && (
          <div role="note" className="theme-interaction-caution mt-2 rounded-card px-4 py-3 text-start">
            {introductionMarkdown(content.warning)}
          </div>
        )}
      </div>
    );
  }

  if (!content.definition) return null;
  return (
    <CategoryIntroFrame activeTab={activeTab} showDivider={showDivider}>
      {introductionMarkdown(content.definition)}
    </CategoryIntroFrame>
  );
}
