import { SmartLink } from "@/components/common/SmartLink";
import { PageHeader } from "@/components/layout/PageHeader";
import { ArticleSection } from "@/components/common/ArticleSection";
import { Icon } from "@/components/common/Icon";
import { IndexCard, IndexCardList, IndexCardListItem } from "@/components/common/IndexCard";
import {
  IndexPanelMasonry,
  INDEX_PANEL_MASONRY_ITEM_CLASS_NAME,
} from "@/components/common/IndexPanelLayout";
import { PublicTableOfContents } from "@/components/common/PublicTableOfContents";
import { PublicTocStrip } from "@/components/common/PublicTocStrip";
import { StickyTocLayout } from "@/components/common/StickyTocLayout";
import { PublicContentShell, PublicSectionHeading } from "@/components/layout/PublicPagePrimitives";
import { CategoryGrid, type CategoryGridGroup } from "@/features/article/components/sections/CategoryGrid";
import { VCodeRenderer } from "@/features/effects/vcode/VCodeRenderer";
import { normalizeVCodeContent } from "@/features/effects/vcode/normalize";
import type { ArtistCreditLinks } from "@/features/effects/vcode/artistCreditLinks";
import type { CategoryDetail } from "../../data/builders/library";
import { hasCommonShortcuts } from "@/data/builders/substanceIndexSections";
import { substanceSectionHref } from "@/data/config/categoryLinks";
import { resolveEffectCategoryHref } from "@/features/effects/pages/effectCategoryLinks";
import { sortSubstances, substanceGroupName } from "@/data/config/substanceGroups";
import { getSubstanceSectionIcon } from "@/data/config/categoryIcons";
import {
  getDrugClassContent,
  type DrugClassContent,
  type DrugClassSection,
} from "@/data/drugClassContent";
import {
  buildCategoryTocItems,
  categorySectionAnchorId,
  resolveDrugClassSections,
  CATEGORY_OVERVIEW_ANCHOR_ID,
  CATEGORY_SUBSTANCES_ANCHOR_ID,
  INITIAL_DRUG_CLASS_SECTION_LIMIT,
  type CategoryEffect,
  type CategorySectionWithEffects,
} from "./categoryPageContents";
import { publicHref } from "@/utils/publicHref";
import { unbrokenCompounds } from "@/utils/proseTypography";
import { slugify } from "@/utils/slug";
import { icons } from "@/utils/iconNames";
import { effectIconName } from "@/utils/josieIcons";
import { getRequestLocale, t } from "@/i18n/server";
import { localizedSubstanceName } from "@/i18n/substanceNames";
import { isRtlLocale } from "@/i18n/localeDirection";

interface CategoryPageProps {
  detail: CategoryDetail;
  effects?: CategoryEffect[];
  drugHrefPrefix?: string;
  artistCreditLinks?: ArtistCreditLinks;
}

const BODY_COPY_CLASS = "theme-text-muted type-supporting-copy type-reading-measure";
const ASIDE_COPY_CLASS = "theme-text-faint type-detail-copy type-reading-measure italic";

function localizeParagraphHtml(value: string): string {
  return value.replace(
    /<p>(.*?)<\/p>/gs,
    (_match, paragraph: string) => `<p>${t(paragraph)}</p>`,
  );
}

function EffectLongSummary({
  effect,
  artistCreditLinks,
}: {
  effect: CategoryEffect;
  artistCreditLinks?: ArtistCreditLinks;
}) {
  const icon = effectIconName(effect.slug);
  const longSummaryContent = normalizeVCodeContent(
    effect.long_summary_ast,
    effect.long_summary_raw,
  );

  return (
    <article
      id={effect.slug}
      className="scroll-mt-24 border-b border-dose-divider pb-8 last:border-b-0 last:pb-0"
    >
      <h3 className="text-xl font-semibold tracking-tight">
        <SmartLink
          href={publicHref.effect(effect.slug)}
          className="group/effect theme-accent-heading theme-focus-ring inline-flex items-center gap-2 transition-opacity hover:opacity-85"
        >
          {icon && <Icon icon={icon} size={20} className="shrink-0" />}
          <span className="min-w-0 break-words">{effect.name}</span>
          <Icon
            icon="lucide:arrow-right"
            className="h-4 w-4 shrink-0 -translate-x-1 opacity-0 transition-[opacity,translate] duration-fast group-hover/effect:translate-x-0 group-hover/effect:opacity-70"
          />
        </SmartLink>
      </h3>

      {longSummaryContent ? (
        <div className="theme-text-secondary prose prose-fuchsia type-reading-measure mt-3">
          <VCodeRenderer
            content={longSummaryContent}
            citations={effect.citations}
            subarticles={effect.subarticles}
            artistCreditLinks={artistCreditLinks}
          />
        </div>
      ) : (
        <p className={`${BODY_COPY_CLASS} mt-3`}>{effect.summary}</p>
      )}
    </article>
  );
}

function EffectSection({
  section,
  effects,
  artistCreditLinks,
}: {
  section: DrugClassSection;
  effects: CategoryEffect[];
  artistCreditLinks?: ArtistCreditLinks;
}) {
  if (effects.length === 0) {
    return null;
  }

  return (
    <ArticleSection
      id={categorySectionAnchorId(section)}
      icon={section.icon}
      heading={t(section.title)}
      spacing="effect"
    >
      <p className={BODY_COPY_CLASS}>{t(section.description)}</p>
      <div className="space-y-8">
        {effects.map((effect) => (
          <EffectLongSummary
            key={effect._id ?? effect.slug}
            effect={effect}
            artistCreditLinks={artistCreditLinks}
          />
        ))}
      </div>
    </ArticleSection>
  );
}

function EffectSectionPanel({
  section,
  effects,
}: {
  section: DrugClassSection;
  effects: CategoryEffect[];
}) {
  return (
    <div
      id={categorySectionAnchorId(section)}
      className={`${INDEX_PANEL_MASONRY_ITEM_CLASS_NAME} scroll-mt-24`}
    >
      <IndexCard
        title={t(section.title)}
        titleHref={resolveEffectCategoryHref(section.title)}
        copySections={[{ items: effects.map((effect) => effect.name) }]}
        icon={section.icon}
        count={effects.length}
        description={t(section.description)}
      >
        <IndexCardList>
          {effects.map((effect) => (
            <IndexCardListItem
              key={effect._id ?? effect.slug}
              id={effect.slug}
              label={effect.name}
              href={publicHref.effect(effect.slug)}
              slug={effect.slug}
            />
          ))}
        </IndexCardList>
      </IndexCard>
    </div>
  );
}

function DrugClassArticleSection({
  content,
  sections,
  artistCreditLinks,
}: {
  content: DrugClassContent;
  sections: CategorySectionWithEffects[];
  artistCreditLinks?: ArtistCreditLinks;
}) {
  const fullSummarySections = sections.slice(0, INITIAL_DRUG_CLASS_SECTION_LIMIT);
  const linkPreviewSections = sections.slice(INITIAL_DRUG_CLASS_SECTION_LIMIT);

  return (
    <>
      <section
        id={CATEGORY_OVERVIEW_ANCHOR_ID}
        className="scroll-mt-24 space-y-4"
      >
        <PublicSectionHeading
          icon={icons.subjectiveEffectIndex}
          title={t(content.title)}
          titleElement="h2"
        />
        <div
          className="theme-text-secondary prose prose-fuchsia type-lead type-reading-measure"
          dangerouslySetInnerHTML={{ __html: unbrokenCompounds(localizeParagraphHtml(content.introHtml)) }}
        />
        <p className={ASIDE_COPY_CLASS}>{unbrokenCompounds(t(content.applicableSubstances))}</p>
        <p className={ASIDE_COPY_CLASS}>
          {t(
            "The article begins with simpler effects and works up toward more complex experiences. Each effect links to its full article.",
          )}
        </p>
      </section>

      {fullSummarySections.map(({ section, effects: sectionEffects }) => (
        <EffectSection
          key={section.title}
          section={section}
          effects={sectionEffects}
          artistCreditLinks={artistCreditLinks}
        />
      ))}

      {linkPreviewSections.length > 0 && (
        <section className="space-y-6 pt-6">
          <PublicSectionHeading
            icon={icons.subjectiveEffectIndex}
            title={t("Further Effects")}
          />
          <p className={BODY_COPY_CLASS}>
            {t(
              "The remaining effect categories are summarized below. Open any effect for its full article, replications, and analysis.",
            )}
          </p>
          <IndexPanelMasonry>
            {linkPreviewSections.map(({ section, effects: sectionEffects }) => (
              <EffectSectionPanel
                key={section.title}
                section={section}
                effects={sectionEffects}
              />
            ))}
          </IndexPanelMasonry>
        </section>
      )}
    </>
  );
}

export function CategoryPage({
  detail,
  effects = [],
  drugHrefPrefix,
  artistCreditLinks,
}: CategoryPageProps) {
  if (detail.classification) {
    const { name, icon } = detail.definition;
    const chemical = detail.classification === "chemical";
    return (
      <PublicContentShell width="narrow" focusTarget>
        <PageHeader
          title={
            <>
              <Icon icon={icon} size="0.9em" className="me-[0.2em] inline-block align-[-0.08em]" />
              {t(name)}
            </>
          }
          mobileTitleLayout="wrap"
          titleClassName="max-w-full wrap-anywhere! text-[length:clamp(1.375rem,5vw,2.5rem)]!"
          description={chemical ? t("Chemical Class") : t("Psychoactive Class")}
          descriptionClassName="type-meta-label theme-text-faint"
          className="mb-8"
        />
        <div id={CATEGORY_SUBSTANCES_ANCHOR_ID} className="mx-auto max-w-lg">
          <IndexCard
            title={t("Substances")}
            titleHref={publicHref.substances()}
            icon={icon}
            hideIcon
            count={detail.total}
          >
            <IndexCardList>
              {sortSubstances(detail.groups.flatMap((group) => group.drugs), getRequestLocale()).map((drug) => {
                const locale = getRequestLocale();
                const displayName = localizedSubstanceName(locale, drug.slug, drug.name);
                const retainedLatin = isRtlLocale(locale) && displayName === drug.name;
                return (
                  <IndexCardListItem
                    key={drug.slug}
                    label={displayName}
                    labelLang={retainedLatin ? "en" : undefined}
                    labelDir={retainedLatin ? "ltr" : undefined}
                    href={`${drugHrefPrefix ?? "/"}${drug.slug}`}
                  />
                );
              })}
            </IndexCardList>
          </IndexCard>
          <SmartLink
            href={chemical ? "/chemical-classes" : publicHref.substances()}
            className="theme-text-secondary theme-focus-ring type-supporting-copy mx-auto mt-6 block w-fit underline underline-offset-4"
          >
            {chemical ? t("All chemical classes") : t("All substances")}
          </SmartLink>
        </div>
      </PublicContentShell>
    );
  }

  const drugClassContent = getDrugClassContent(detail.definition.key);
  const sectionsWithEffects = resolveDrugClassSections(drugClassContent, effects);
  const tocItems = buildCategoryTocItems({
    sections: sectionsWithEffects,
    hasOverview: Boolean(drugClassContent),
    substanceCount: detail.total,
    substanceIcon: detail.definition.icon,
  }).map((item) => ({
    ...item,
    label:
      item.id === CATEGORY_SUBSTANCES_ANCHOR_ID
        ? `${t("Substances")} (${detail.total})`
        : t(item.label),
  }));
  const hasTableOfContents = tocItems.length > 1;
  const substanceGroups: CategoryGridGroup[] = detail.groups.map((group) => {
    // A class with one list would only repeat the page title and icon.
    const isWholeClass = group.name === detail.definition.name;
    return {
      key: slugify(group.name),
      name: isWholeClass ? "Substances" : group.name,
      titleHref: isWholeClass ? undefined : substanceSectionHref(group.name),
      icon: (isWholeClass ? undefined : getSubstanceSectionIcon(group.name)) ?? detail.definition.icon,
      hideIcon: isWholeClass,
      total: group.drugs.length,
      drugs: group.drugs,
    };
  });
  const repeatsCount = substanceGroups.length === 1 && substanceGroups[0].hideIcon;
  const listSummary = (
    <p className="theme-text-muted type-supporting-copy text-balance">
      <span className="theme-text-secondary font-medium">
        {detail.total === 1 ? t("1 substance") : t("{{count}} substances", { count: detail.total })}
      </span>
      {hasCommonShortcuts(detail.groups) && (
        <span className="mt-1 block">{t("Common substances are also listed in their chemical families.")}</span>
      )}
    </p>
  );

  return (
    <main
      id="main-content"
      tabIndex={-1}
      className="theme-page-shell min-h-screen focus:outline-none"
    >
      <StickyTocLayout
        toc={
          hasTableOfContents ? (
            <PublicTableOfContents items={tocItems} variant="bare" />
          ) : null
        }
        maxWidthClass={hasTableOfContents ? "max-w-4xl" : "max-w-6xl"}
        contentClassName={hasTableOfContents ? "gap-10 text-start" : "gap-6 text-start sm:gap-8"}
        className={hasTableOfContents ? "theme-toc-strip-scope" : undefined}
      >
        {hasTableOfContents && <PublicTocStrip items={tocItems} />}

        <PageHeader
          title={t(substanceGroupName(detail.definition.name))}
          icon={detail.definition.icon}
          align={hasTableOfContents ? "left" : "center"}
          description={drugClassContent || repeatsCount ? undefined : listSummary}
          descriptionClassName="mx-auto"
          className="mb-0 gap-2"
        />

        {drugClassContent && (
          <DrugClassArticleSection
            content={drugClassContent}
            sections={sectionsWithEffects}
            artistCreditLinks={artistCreditLinks}
          />
        )}

        <section
          id={CATEGORY_SUBSTANCES_ANCHOR_ID}
          className={drugClassContent ? "scroll-mt-24 space-y-6 pt-6" : "scroll-mt-24 space-y-6"}
        >
          {drugClassContent && (
            <div className="space-y-2">
              <PublicSectionHeading
                icon={detail.definition.icon}
                title={t("Substances")}
              />
              {listSummary}
            </div>
          )}
          {substanceGroups.length > 0 ? (
            <CategoryGrid
              groups={substanceGroups}
              drugHrefPrefix={drugHrefPrefix ?? "/"}
              maxColumns={hasTableOfContents ? 2 : 3}
              substanceView={`class:${detail.definition.key}`}
            />
          ) : (
            <p className={BODY_COPY_CLASS}>
              {t("No compounds are currently mapped to this category.")}
            </p>
          )}
          <SmartLink
            href={publicHref.substances()}
            className="theme-text-secondary theme-focus-ring type-supporting-copy mx-auto block w-fit underline underline-offset-4"
          >
            {t("All substances")}
          </SmartLink>
        </section>
      </StickyTocLayout>
    </main>
  );
}
