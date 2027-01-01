import type { IconName } from "@/components/common/Icon";
import {
  IndexCard,
  IndexCardList,
  IndexCardListItem,
  IndexCardSection,
} from "@/components/common/IndexCard";
import { resolveEffectNameAlias } from "@/data/effectNameAliases";
import { cn } from "@/lib/utils";
import { formatNumericRanges } from "@/utils/factFormat";
import { resolveEffectCategoryHref } from "../../pages/effectCategoryLinks";
import { resolveEffectCategoryIcon } from "../../pages/effectsIndexConfig";
import type { VCodePanelSection } from "../panelModel";
import { normalizeInternalPath, resolveInternalHref } from "./IntLink";

const PANEL_CATEGORIES_BY_SOURCE_FILE: Record<string, string> = {
  "eye.svg": "visual",
  "user.svg": "cognitive",
  "child.svg": "physical",
  "cogs.svg": "multisensory",
};

const FALLBACK_PANEL_ICON: IconName = "lucide:layout-list";

function panelHref(target: string, parentTitle: string) {
  const href = resolveInternalHref(target);
  if (href) {
    const category = href.match(/^\/effects\/category\/([^/?#]+)$/);
    return category ? resolveEffectCategoryHref(category[1], parentTitle) : href;
  }

  // Some retired effect slugs still have a curated equivalent in the index.
  const missing = normalizeInternalPath(target).match(/^\/effects\/([^/?#]+)(.*)$/);
  if (!missing) return undefined;
  const alias = resolveEffectNameAlias(missing[1]);
  return alias ? `${alias}${missing[2]}` : undefined;
}

export function resolveEffectListPanelIcon(title: string, sourceIcon?: string): IconName {
  const categoryIcon = resolveEffectCategoryIcon(
    title.trim().toLowerCase() === "other" ? "multisensory" : title,
  );
  if (categoryIcon) return categoryIcon;

  const sourceFile = sourceIcon?.trim().toLowerCase() ?? "";
  const sourceCategory = Object.prototype.hasOwnProperty.call(PANEL_CATEGORIES_BY_SOURCE_FILE, sourceFile)
    ? PANEL_CATEGORIES_BY_SOURCE_FILE[sourceFile]
    : undefined;
  return (
    (sourceCategory ? resolveEffectCategoryIcon(sourceCategory) : undefined) ??
    FALLBACK_PANEL_ICON
  );
}

interface EffectListPanelProps {
  id?: string;
  title: string;
  sourceIcon?: string;
  sections: VCodePanelSection[];
  sectionIds?: (string | undefined)[];
}

export function EffectListPanel({
  id,
  title,
  sourceIcon,
  sections,
  sectionIds,
}: EffectListPanelProps) {
  const lists = sections.map((section) => ({
    title: section.title,
    href: section.titleHref
      ? panelHref(section.titleHref, title)
      : section.title && resolveEffectCategoryHref(section.title, title),
    rows: section.rows.flatMap((row) => [
      { ...row, depth: 0 as const },
      ...(row.children ?? []).map((child) => ({ ...child, depth: 1 as const })),
    ]),
  }));

  return (
    <div id={id} className={cn("not-prose", id && "scroll-mt-24")}>
      <IndexCard
        title={title}
        titleHref={resolveEffectCategoryHref(title)}
        icon={resolveEffectListPanelIcon(title, sourceIcon)}
        count={lists.reduce((total, section) => total + section.rows.length, 0)}
        copySections={lists.map((section) => ({
          title: section.title,
          items: section.rows.map((row) => row.label),
        }))}
      >
        {lists.map((section, sectionIndex) => (
          <IndexCardSection
            key={section.title ?? sectionIndex}
            id={sectionIds?.[sectionIndex]}
            title={section.title}
            count={section.rows.length}
            titleHref={section.href}
            parentTitle={title}
          >
            <IndexCardList>
              {section.rows.map((row) => (
                <IndexCardListItem
                  key={`${row.href}-${row.label}`}
                  label={row.label}
                  href={panelHref(row.href, title)}
                  meta={row.meta && formatNumericRanges(row.meta.replace(/^\((.*)\)$/, "$1"))}
                  depth={row.depth}
                />
              ))}
            </IndexCardList>
          </IndexCardSection>
        ))}
      </IndexCard>
    </div>
  );
}
