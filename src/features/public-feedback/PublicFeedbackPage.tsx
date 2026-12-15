import { SmartLink } from "@/components/common/SmartLink";
import { PageHeader } from "@/components/layout/PageHeader";
import { PublicContentShell } from "@/components/layout/PublicPagePrimitives";
import type { PublicFeedbackEntry } from "@/data/feedback/publicFeedbackLog";
import { PublicFeedbackLogView } from "@/features/public-feedback/PublicFeedbackLogView.client";
import { t } from "@/i18n/server";
import { publicHref } from "@/utils/publicHref";

const linkClassName =
  "theme-accent-heading theme-focus-ring rounded font-semibold underline decoration-[color-mix(in_srgb,currentColor_35%,transparent)] decoration-1 underline-offset-2 hover:decoration-current";

interface PublicFeedbackPageProps {
  entries: readonly PublicFeedbackEntry[];
  article: { slug: string; title: string } | null;
}

export function PublicFeedbackPage({
  entries,
  article,
}: PublicFeedbackPageProps) {
  return (
    <PublicContentShell focusTarget width="standard">
      <PageHeader
        icon="lucide:message-square-text"
        title={
          article
            ? t("Reader feedback for {{name}}", { name: article.title })
            : t("Reader feedback log")
        }
        description={
          article ? (
            <>
              {t("Anonymized reader reports on the")}{" "}
              <SmartLink
                href={publicHref.substance(article.slug)}
                className={linkClassName}
              >
                {article.title}
              </SmartLink>{" "}
              {t("article and what editors did about each one.")}{" "}
              <SmartLink href={publicHref.feedback()} className={linkClassName}>
                {t("Browse all sitewide feedback")}
              </SmartLink>
              .
            </>
          ) : (
            t(
              "Anonymized summaries of reader reports, error catches, and feature requests—paired with a plain note on what we checked, fixed, or queued.",
            )
          )
        }
      />

      <PublicFeedbackLogView
        entries={entries}
        articleSlug={article?.slug ?? null}
      />
    </PublicContentShell>
  );
}
