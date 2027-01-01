import { SmartLink } from "@/components/common/SmartLink";
import { formatMessage, type Translate } from "@/i18n/messages";
import { Icon } from "@/components/common/Icon";
import { PublicAttributionSection } from "@/components/layout/PublicContentPrimitives";
import { resolveContributorHref, type ContributorDirectory } from "@server/contributorDirectory";

interface EffectContributorsSectionProps {
  contributors: string[];
  contributorDirectory?: ContributorDirectory;
  t?: Translate;
}

export function EffectContributorsSection({
  contributors,
  contributorDirectory = [],
  t = formatMessage,
}: EffectContributorsSectionProps) {
  if (contributors.length === 0) {
    return null;
  }

  return (
    <PublicAttributionSection align="start">
      <span className="flex flex-wrap items-center gap-x-1.5 gap-y-1">
      <Icon icon="lucide:users" size={14} className="theme-icon-muted shrink-0" />
      <span className="font-medium">{t("Contributors:")}</span>
      {contributors.map((contributor, index) => {
        const href = resolveContributorHref(contributor, contributorDirectory);

        return (
          <span key={contributor} className="whitespace-nowrap">
            {href ? (
              <SmartLink
                href={href}
                className="theme-accent-heading theme-focus-ring rounded-chip transition hover:opacity-90"
              >
                {contributor}
              </SmartLink>
            ) : (
              <span className="theme-text-secondary">{contributor}</span>
            )}
            {index < contributors.length - 1 && (
              <span className="theme-text-faint ms-1.5">&middot;</span>
            )}
          </span>
        );
      })}
      </span>
    </PublicAttributionSection>
  );
}
