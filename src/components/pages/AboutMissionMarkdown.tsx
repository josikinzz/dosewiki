import ReactMarkdown from "react-markdown";
import remarkBreaks from "remark-breaks";
import remarkGfm from "remark-gfm";
import { publicMarkdownComponents } from "./PublicMarkdownBody";

export const ABOUT_PROSE_MEASURE_CLASS = "max-w-[65ch]";
const BODY_CLASS = "theme-text-secondary type-supporting-copy mt-4 first:mt-0";
const LIST_CLASS = "theme-text-secondary type-supporting-copy mt-4 space-y-2 pl-6 marker:text-dose-accent-muted";

export function AboutMissionMarkdown({ content }: { content: string }) {
  return (
    <div className={ABOUT_PROSE_MEASURE_CLASS}>
      <ReactMarkdown
        components={{
          ...publicMarkdownComponents,
          p: ({ node: _node, ...props }) => <p className={BODY_CLASS} {...props} />,
          ul: ({ node: _node, ...props }) => <ul className={`${LIST_CLASS} list-disc`} {...props} />,
          ol: ({ node: _node, ...props }) => <ol className={`${LIST_CLASS} list-decimal`} {...props} />,
        }}
        remarkPlugins={[remarkGfm, remarkBreaks]}
      >
        {content}
      </ReactMarkdown>
    </div>
  );
}
