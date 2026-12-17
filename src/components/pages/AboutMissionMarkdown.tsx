import ReactMarkdown from "react-markdown";
import remarkBreaks from "remark-breaks";
import remarkGfm from "remark-gfm";
import { publicMarkdownComponents } from "./PublicMarkdownBody";

export const ABOUT_PROSE_MEASURE_CLASS = "max-w-[65ch]";
const LEAD_CLASS =
  "theme-text-primary mt-4 text-[length:var(--type-size-lead)] leading-[var(--type-leading-relaxed)] text-pretty first:mt-0";
const BODY_CLASS = "theme-text-secondary type-supporting-copy mt-4 first:mt-0";
const LIST_CLASS = "theme-text-secondary type-supporting-copy mt-4 space-y-2 pl-6 marker:text-dose-accent-muted";

export function AboutMissionMarkdown({ content }: { content: string }) {
  return (
    <div className={ABOUT_PROSE_MEASURE_CLASS}>
      <ReactMarkdown
        components={{
          ...publicMarkdownComponents,
          p: ({ node, children, ...props }) => {
            const isFirst = node?.position?.start.line === 1 || node?.position?.start.offset === 0;

            if (isFirst && typeof children === "string") {
              const [firstWord, ...rest] = children.split(" ");
              return (
                <p className={LEAD_CLASS} {...props}>
                  <span className="theme-accent-heading font-bold">{firstWord}</span> {rest.join(" ")}
                </p>
              );
            }

            return (
              <p className={BODY_CLASS} {...props}>
                {children}
              </p>
            );
          },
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
