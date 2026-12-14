import { IconBadge } from "@/components/common/IconBadge";
import { formatMessage, type Translate } from "@/i18n/messages";
import { icons } from "@/utils/iconNames";
import { CategoryGrid } from "@/features/article/components/sections/CategoryGrid";
import type { DosageCategoryGroup } from "@/data/builders/library";

/**
 * Counts the distinct substances a reader can open from the groups. A
 * substance listed under several categories counts once, and rows without a
 * public page are not counted.
 */
export function countRelatedSubstances(
  groups: readonly DosageCategoryGroup[],
  linkableSubstanceSlugs?: readonly string[],
): number {
  const linkable = linkableSubstanceSlugs ? new Set(linkableSubstanceSlugs) : null;
  const slugs = new Set<string>();
  for (const group of groups) {
    const sections = (group.sections ?? []).filter((section) => section.drugs.length > 0);
    const drugs = sections.length > 0 ? sections.flatMap((section) => section.drugs) : group.drugs;
    for (const drug of drugs) {
      if (!linkable || linkable.has(drug.slug)) slugs.add(drug.slug);
    }
  }
  return slugs.size;
}

interface RelatedSubstancesSectionProps {
  groups: DosageCategoryGroup[];
  drugHrefPrefix?: string;
  categoryHrefPrefix?: string;
  linkableSubstanceSlugs: readonly string[];
  showHeading?: boolean;
  t?: Translate;
}

export function RelatedSubstancesSection({ 
  groups,
  drugHrefPrefix,
  categoryHrefPrefix,
  linkableSubstanceSlugs,
  showHeading = true,
  t = formatMessage,
}: RelatedSubstancesSectionProps) {
  if (groups.length === 0) {
    return null;
  }
  const total = countRelatedSubstances(groups, drugHrefPrefix ? linkableSubstanceSlugs : undefined);

  return (
    <div>
      {showHeading ? (
        <h2 className="mb-4 flex items-center gap-3 text-lg font-semibold text-dose-accent">
          <IconBadge icon={icons.substanceIndex} label={t("Related Substances")} />
          {t("Related Substances")}
          <span className="ml-2 text-sm font-normal text-dose-text-faint">
            ({total})
          </span>
        </h2>
      ) : (
        <p className="theme-text-secondary mb-4 text-sm">
          {total === 1
            ? t("{{count}} substance currently linked to this effect.", { count: total })
            : t("{{count}} substances currently linked to this effect.", { count: total })}
        </p>
      )}
      <CategoryGrid
        groups={groups}
        drugHrefPrefix={drugHrefPrefix}
        categoryHrefPrefix={categoryHrefPrefix}
        linkableDrugSlugs={linkableSubstanceSlugs}
        hideEmptyGroups
        maxColumns={2}
      />
    </div>
  );
}
