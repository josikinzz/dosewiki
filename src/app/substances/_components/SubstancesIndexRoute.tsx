import type { ReactNode } from "react";
import { PrePaintRouteStateCover } from "@/components/common/PrePaintRouteStateCover";
import { CategoryIntro } from "@/components/pages/CategoryIntro";
import { DosagesPage } from "@/components/pages/DosagesPage";
import { SUBSTANCE_INDEX_SUPER_TABS, substanceIndexTitle } from "@/components/pages/substanceIndexTabs";
import { SITE_FLAVOR_CONFIG } from "@/config/siteFlavor";
import { applyPlaceholders } from "@/data/content/about";
import { hasCategoryTabContent, type CategoryTabContent } from "@/data/categoryTabContent";
import { t } from "@/i18n/server";
import { DRUG_CLASS_CONTENT } from "@/data/drugClassContent";
import { msg } from "@/i18n/messages";
import { pageSocialCardImage } from "@/data/mappings/pageSocialCardUrl";
import {
  SUBSTANCE_INDEX_DEFAULT_VIEW,
  SUBSTANCE_INDEX_LEGACY_COVER_ID,
  SUBSTANCE_INDEX_VIEW_PARAMS,
  substanceIndexViewPath,
  type SubstanceIndexView,
} from "@/utils/indexViewRoutes";
import { slugify } from "@/utils/slug";
import { buildItemListSchema, serializeJsonLd } from "@/utils/seo/structuredData";
import { isDirectUrlOnlySubstance } from "@/schema/substance/substanceVisibilityPolicy";
import { buildSubstanceClassDetail } from "@/data/builders/substanceIndexSections";
import { substanceGroupName } from "@/data/config/substanceGroups";
import { substanceGroupDescription } from "@server/next/routeLoaders.taxonomy";
import { getCategoryDefinitions } from "@server/next/categoryDefinitions";
import { getCopyByKeys, getCopyKeysByPrefix } from "@server/next/copyBlocks";
import { getSubstancesLayoutRouteOutcome } from "@server/next/publicRouteOutcomes";
import {
  buildPublicPageMetadata,
  buildSiteUrl,
  getPublicRoutePath,
} from "@server/next/publicSite";

const ITEM_LIST_LIMIT = 100;
const SUBSTANCE_INDEX_COPY_KEYS = [
  "seo-substances-index-description",
  ...getCopyKeysByPrefix("substances-category-"),
];

const LEGACY_HASHES = [
  SUBSTANCE_INDEX_DEFAULT_VIEW,
  ...SUBSTANCE_INDEX_VIEW_PARAMS.map(({ view }) => view),
];

function translateTabContent(content: CategoryTabContent): CategoryTabContent {
  return {
    ...content,
    definition: content.definition ? t(content.definition) : content.definition,
    warning: content.warning ? t(content.warning) : content.warning,
  };
}

function buildSubstanceIndexIntros(
  definitions: Record<string, CategoryTabContent>,
): Record<string, ReactNode> {
  const contentByTab = new Map<string, CategoryTabContent>(Object.entries(definitions));
  for (const superTab of SUBSTANCE_INDEX_SUPER_TABS) {
    contentByTab.set(superTab.id, definitions[superTab.id] ?? superTab.content);
  }

  const intros: Record<string, ReactNode> = {};
  for (const [tab, content] of contentByTab) {
    const translated = translateTabContent(content);
    if (tab !== "all" && hasCategoryTabContent(translated)) {
      intros[tab] = <CategoryIntro content={translated} activeTab={tab} compact />;
    }
  }
  return intros;
}
/**
 * The index never lists direct-URL-only records, so public pages leave them
 * out of the client payload. Editor builds keep the full list.
 */
function indexedSubstances<T extends { priority: string | null }>(substances: T[]) {
  if (process.env.NEXT_PUBLIC_EDITOR_BUILD === "true") return substances;
  return substances.filter((substance) => !isDirectUrlOnlySubstance(substance.priority));
}

type SubstancesLayout = Extract<Awaited<ReturnType<typeof getSubstancesLayoutRouteOutcome>>, { state: "found" }>;

/** The name and size of one tab, or null for the full index. */
function describeView(pathname: string, { layout, substances }: SubstancesLayout) {
  const view = SUBSTANCE_INDEX_VIEW_PARAMS.find((item) => substanceIndexViewPath(item.view) === pathname)?.view;
  if (!view) return null;
  const superTab = SUBSTANCE_INDEX_SUPER_TABS.find(({ id }) => id === view);
  const keys = superTab?.memberKeys ?? [view];
  const categories = layout.categories.filter(({ key }) => keys.includes(key));
  if (categories.length === 0) return null;
  const listed = new Map(indexedSubstances(substances).map(({ name, slug }) => [slug, { name, slug }]));
  const slugs = categories.flatMap((category) =>
    buildSubstanceClassDetail(category, (slug) => listed.get(slugify(slug)) ?? null)
      .groups.flatMap(({ drugs }) => drugs.map(({ slug }) => slug)));
  return {
    label: t(superTab?.label ?? substanceGroupName(categories[0].label)),
    count: new Set(slugs).size,
  };
}

export async function getSubstancesIndexMetadata(
  pathname: string,
  options: { canonicalPathname?: string } = {},
) {
  const [outcome, copy] = await Promise.all([
    getSubstancesLayoutRouteOutcome(),
    getCopyByKeys(SUBSTANCE_INDEX_COPY_KEYS),
  ]);
  if (outcome.state === "unavailable") throw new Error("Public category layout is unavailable.");
  const view = describeView(pathname, outcome);
  const substanceCount = outcome.substances.length;
  const template =
    copy.text("seo-substances-index-description") ||
    msg(`Browse {{substanceCount}} substance records in {{siteName}}.`);

  return buildPublicPageMetadata({
    title: substanceIndexTitle(t(msg("Substance Index")), view?.label),
    description: view ? substanceGroupDescription(view.count, view.label) : applyPlaceholders(t(template, { substanceCount, siteName: SITE_FLAVOR_CONFIG.name }), {
      substanceCount,
      siteName: SITE_FLAVOR_CONFIG.name,
    }),
    pathname: options.canonicalPathname ?? pathname,
    socialImage: pageSocialCardImage(
      "substances",
      `${SITE_FLAVOR_CONFIG.name} ${t(msg("Substance Index"))}`,
    ),
  });
}

export async function SubstancesIndexRoute({
  initialView,
  pathname,
}: {
  initialView: SubstanceIndexView;
  pathname: string;
}) {
  const [outcome, copy] = await Promise.all([
    getSubstancesLayoutRouteOutcome(),
    getCopyByKeys(SUBSTANCE_INDEX_COPY_KEYS),
  ]);

  if (outcome.state === "unavailable") {
    throw new Error("Public category layout is unavailable.");
  }

  const canonicalUrl = buildSiteUrl(pathname);
  const itemListJsonLd = serializeJsonLd(
    buildItemListSchema({
      url: canonicalUrl,
      name: `${SITE_FLAVOR_CONFIG.name} ${t(msg("Substance Index"))}`,
      description: t(msg("Browse {{siteName}} substance records by psychoactive class, chemical class, and safety context."), { siteName: SITE_FLAVOR_CONFIG.name }),
      items: outcome.substances
        .slice(0, ITEM_LIST_LIMIT)
        .map((substance) => ({
          name: substance.name,
          url: buildSiteUrl(
            getPublicRoutePath({
              family: "substance",
              params: { slug: substance.slug },
            }),
          ),
        })),
    }),
  );

  return (
    <>
      <PrePaintRouteStateCover
        id={SUBSTANCE_INDEX_LEGACY_COVER_ID}
        legacyHashes={LEGACY_HASHES}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: itemListJsonLd }}
      />
      <DosagesPage
        key={initialView}
        initialView={initialView}
        layout={outcome.layout}
        substances={indexedSubstances(outcome.substances)}
        guideKeys={DRUG_CLASS_CONTENT.map(({ categoryKey }) => categoryKey)}
        intros={buildSubstanceIndexIntros(getCategoryDefinitions(copy))}
      />
    </>
  );
}
