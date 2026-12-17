import { buildPublicPageMetadata } from "@server/next/publicSite";
import { flavoredCopyKey, flavoredCopyText, getCopyByKeys } from "@server/next/copyBlocks";
import { Icon } from "@/components/common/Icon";
import { proseLinkClassName } from "@/components/common/ProseLink";
import { SmartLink } from "@/components/common/SmartLink";
import { PageHeader } from "@/components/layout/PageHeader";
import { PublicContentShell } from "@/components/layout/PublicPagePrimitives";
import { Surface } from "@/components/ui/surface";
import { SiteFeedbackForm } from "@/features/site-feedback/components/SiteFeedbackForm";
import { SITE_FLAVOR_CONFIG } from "@/config/siteFlavor";
import { publicHref } from "@/utils/publicHref";

export async function generateMetadata() {
  const copy = await getCopyByKeys([flavoredCopyKey("seo-about-feedback-description")]);

  return buildPublicPageMetadata({
    title: "General feedback",
    description: flavoredCopyText(
      copy,
      "seo-about-feedback-description",
      `Send the ${SITE_FLAVOR_CONFIG.name} editors private feedback about the site: an article request, a technical issue, design, performance, or accessibility.`,
    ),
    pathname: "/about/feedback",
  });
}

export default function SiteFeedbackPage() {
  return (
    <PublicContentShell width="narrow">
      <PageHeader
        title="General feedback"
        icon="lucide:message-circle"
        align="left"
        description={`Feedback about ${SITE_FLAVOR_CONFIG.name} as a whole: the site, its features, its design. For corrections to a specific article, use the \u201CSuggest an edit\u201D box at the bottom of that article.`}
      />

      <Surface
        variant="card"
        padding="md"
        radius="lg"
        className="mb-5 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between"
      >
        <div className="flex items-start gap-2.5">
          <Icon
            icon="lucide:message-square-text"
            size={18}
            className="text-[var(--theme-accent-strong)] mt-0.5 shrink-0"
          />
          <p className="theme-text-secondary text-sm leading-relaxed">
            Want to see what readers have flagged and what we did about each report? Raw submissions stay private, and anonymized summaries are published in our log.
          </p>
        </div>
        <SmartLink
          href={publicHref.feedback()}
          className={`${proseLinkClassName} inline-flex shrink-0 items-center gap-1 text-sm font-semibold`}
        >
          View public feedback log
          <Icon icon="lucide:arrow-right" size={14} />
        </SmartLink>
      </Surface>

      <Surface variant="subtle" padding="lg" radius="xl">
        <SiteFeedbackForm />
      </Surface>
    </PublicContentShell>
  );
}
