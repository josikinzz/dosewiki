import ReactMarkdown from "react-markdown";
import remarkBreaks from "remark-breaks";
import remarkGfm from "remark-gfm";

import { publicMarkdownComponents } from "@/components/pages/PublicMarkdownBody";
import { t } from "@/i18n/server";

const noticeMarkdownComponents = {
  ...publicMarkdownComponents,
  p: ({ node: _node, ...props }: { node?: unknown }) => (
    <p className="theme-text-secondary mt-4 text-base leading-7 first:mt-0" {...props} />
  ),
};

export function ReplicationsFairUseNotice({ body }: { body: string }) {
  return (
    <section
      aria-label={t("Fair use and takedown notice")}
      className="mx-auto mt-4 w-full max-w-7xl"
    >
      <div className="max-w-3xl">
        <ReactMarkdown
          skipHtml
          remarkPlugins={[remarkGfm, remarkBreaks]}
          components={noticeMarkdownComponents}
        >
          {body}
        </ReactMarkdown>
      </div>
    </section>
  );
}
