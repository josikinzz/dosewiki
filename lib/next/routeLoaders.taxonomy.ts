import "server-only";

import { cache } from "react";
import { enrichEffectPreviews } from "../../src/features/effects/pages/enrichEffectPreviews";
import {
  getPublicEffectSummariesBySlugs,
  getPublicEffects,
  getPublicArtistCreditRows,
  type PublicEffectPreview,
} from "@server/data/publicData";
import { getPublicCategoryDetail, getPublicMechanismDetail } from "@server/data/publicLibrary";
import {
  buildArtistCreditLinks,
  type ArtistCreditLinks,
} from "../../src/features/effects/vcode/artistCreditLinks";
import { effectMatchesCategorySlug, getEffectCategoryDefinition } from "../../src/data/effectCategoryDefinitions";
import {
  getCategoryRouteAlias,
  getEffectCategoryRouteAlias,
  getEffectCategoryRouteAliasParams,
} from "./publicRouteAliases";
import { movedMechanism, qualifiedMechanismName } from "../../src/data/config/publishedMechanisms";
import { substanceGroupName } from "../../src/data/config/substanceGroups";
import type { LiveLocale } from "./localeHostPolicy";
import { msg } from "../../src/i18n/messages";
import { nameCollator } from "./nameCollator";
import { t } from "../../src/i18n/requestLocale";
import { getPublicRoutePath, type PublicRouteIdentity } from "./publicSite";
import {
  getStaticEffectCategoryParams,
} from "./staticParams";
import { toRouteMetadata, type RouteMetadataSource } from "./routeLoaderResults";
import { localizeRecords } from "../translation/liveTranslation";
import { getDrugClassContent } from "../../src/data/drugClassContent";
import {
  resolveDrugClassSections,
  INITIAL_DRUG_CLASS_SECTION_LIMIT,
  type CategoryEffect,
} from "../../src/components/pages/categoryPageContents";

export type TaxonomyRouteFamily =
  | "category"
  | "effectCategory"
  | "mechanism"
  | "mechanismQualifier";

export type TaxonomyRouteParams<TFamily extends TaxonomyRouteFamily> = Extract<
  PublicRouteIdentity,
  { family: TFamily }
>["params"];

export interface TaxonomyRouteDescriptor<TFamily extends TaxonomyRouteFamily, TDetail> {
  routeFamily: TFamily;
  getDetail: (params: TaxonomyRouteParams<TFamily>) => Promise<TDetail>;
  getMetadata: (input: { params: TaxonomyRouteParams<TFamily>; detail: TDetail | null }) => RouteMetadataSource;
  getAlias?: (params: TaxonomyRouteParams<TFamily>) => TaxonomyRouteParams<TFamily> | null;
  isMissing?: (detail: TDetail) => boolean;
  getStaticParams?: () => Promise<TaxonomyRouteParams<TFamily>[]>;
}

type TaxonomyOkRouteResult<TDetail> = {
  kind: "ok";
  detail: NonNullable<TDetail>;
  metadata: RouteMetadataSource;
  canonicalRoute: PublicRouteIdentity;
};

export type TaxonomyRouteResult<TDetail> =
  | TaxonomyOkRouteResult<TDetail>
  | { kind: "not-found"; metadata: RouteMetadataSource; canonicalRoute: PublicRouteIdentity }
  | {
      kind: "redirect";
      target: string;
      metadata: RouteMetadataSource;
      canonicalRoute: PublicRouteIdentity;
    };

export async function loadTaxonomyRoute<TFamily extends TaxonomyRouteFamily, TDetail>(
  descriptor: TaxonomyRouteDescriptor<TFamily, TDetail>,
  params: TaxonomyRouteParams<TFamily>,
): Promise<TaxonomyRouteResult<TDetail>> {
  const requestedRoute = {
    family: descriptor.routeFamily,
    params,
  } as Extract<PublicRouteIdentity, { family: TFamily }>;
  const aliasTarget = descriptor.getAlias?.(params) ?? null;

  if (aliasTarget) {
    return {
      kind: "redirect",
      target: getPublicRoutePath({
        family: descriptor.routeFamily,
        params: aliasTarget,
      } as Extract<PublicRouteIdentity, { family: TFamily }>),
      metadata: toRouteMetadata(descriptor.getMetadata({ params, detail: null })),
      canonicalRoute: requestedRoute,
    };
  }

  const detail = await descriptor.getDetail(params);
  const metadata = toRouteMetadata(descriptor.getMetadata({ params, detail }));

  const missing = descriptor.isMissing ? descriptor.isMissing(detail) : detail == null;

  if (missing) {
    return { kind: "not-found", metadata, canonicalRoute: requestedRoute };
  }

  return {
    kind: "ok",
    detail: detail as NonNullable<TDetail>,
    metadata,
    canonicalRoute: requestedRoute,
  };
}

export async function loadTaxonomyStaticParams<TFamily extends TaxonomyRouteFamily, TDetail>(
  descriptor: TaxonomyRouteDescriptor<TFamily, TDetail>,
): Promise<TaxonomyRouteParams<TFamily>[]> {
  return descriptor.getStaticParams ? await descriptor.getStaticParams() : [];
}

export function substanceGroupDescription(count: number, name: string): string {
  return count === 1
    ? t(msg("Browse the one substance grouped under {{name}}."), { name })
    : t(msg("Browse {{count}} substances grouped under {{name}}."), { count, name });
}

type CategoryDetailData = Awaited<ReturnType<typeof getPublicCategoryDetail>>;

const categoryRouteDescriptor: TaxonomyRouteDescriptor<"category", CategoryDetailData> = {
  routeFamily: "category",
  getAlias: ({ categoryKey }) => {
    const alias = getCategoryRouteAlias(categoryKey);
    return alias ? { categoryKey: alias } : null;
  },
  getDetail: ({ categoryKey }) => getPublicCategoryDetail(categoryKey),
  getMetadata: ({ detail }) => ({
    title: detail ? substanceGroupName(detail.definition.name) : msg("Category"),
    description: detail
      ? substanceGroupDescription(detail.total, t(substanceGroupName(detail.definition.name)))
      : t(msg("Browse substances by category.")),
  }),
};

export const loadCategoryMetadataRoute = cache((categoryKey: string) =>
  loadTaxonomyRoute(categoryRouteDescriptor, { categoryKey }),
);

export type CategoryRouteResult =
  | (TaxonomyOkRouteResult<CategoryDetailData> & {
      effects: CategoryEffect[];
      artistCreditLinks: ArtistCreditLinks;
    })
  | Exclude<TaxonomyRouteResult<CategoryDetailData>, { kind: "ok" }>;

export const loadCategoryRoute = cache(async (
  categoryKey: string,
  locale: LiveLocale | null = null,
): Promise<CategoryRouteResult> => {
  const previewsRead = getPublicEffects();
  const artistCreditRowsRead = getPublicArtistCreditRows();
  void previewsRead.catch(() => undefined);
  void artistCreditRowsRead.catch(() => undefined);
  const result = await loadCategoryMetadataRoute(categoryKey);

  if (result.kind !== "ok") {
    return result;
  }

  const content = getDrugClassContent(result.detail.definition.key);
  if (!content?.sections?.length) {
    return { ...result, effects: [], artistCreditLinks: new Map() };
  }
  const previews = await previewsRead;
  const sections = resolveDrugClassSections(content, previews);
  const selectedSlugs = new Set(sections.flatMap(({ effects }) => effects.map(({ slug }) => slug)));
  const summarySlugs = [...new Set(sections
    .slice(0, INITIAL_DRUG_CLASS_SECTION_LIMIT)
    .flatMap(({ effects }) => effects.map(({ slug }) => slug)))];
  const [summaries, artistCreditRows] = await Promise.all([
    getPublicEffectSummariesBySlugs(summarySlugs),
    summarySlugs.length > 0 ? artistCreditRowsRead : Promise.resolve([]),
  ]);
  const canonicalEffects = enrichEffectPreviews(
    previews.filter(({ slug }) => selectedSlugs.has(slug)),
    summaries,
  );
  const effects = locale
    ? (await localizeRecords(canonicalEffects, locale.code, "effect")).records
    : canonicalEffects;

  return {
    ...result,
    effects,
    artistCreditLinks: buildArtistCreditLinks(artistCreditRows),
  };
});

type EffectCategoryDetailData = PublicEffectPreview[] | null;

async function getEffectCategoryDetail(
  categorySlug: string,
  locale: LiveLocale | null = null,
): Promise<EffectCategoryDetailData> {
  if (!getEffectCategoryDefinition(categorySlug)) {
    return null;
  }

  const canonicalEffects = (await getPublicEffects())
    .filter((effect) => effectMatchesCategorySlug(effect, categorySlug));
  const effects = locale
    ? (await localizeRecords(canonicalEffects, locale.code, "effect")).records
    : canonicalEffects;

  const byName = nameCollator(locale?.code ?? "en");
  return [...effects].sort((a, b) => byName.compare(a.name, b.name));
}

export const effectCategoryRouteDescriptor: TaxonomyRouteDescriptor<
  "effectCategory",
  EffectCategoryDetailData
> = {
  routeFamily: "effectCategory",
  getStaticParams: async () => [
    ...((await getStaticEffectCategoryParams()) as { categorySlug: string }[]),
    ...getEffectCategoryRouteAliasParams(),
  ],
  getAlias: ({ categorySlug }) => {
    const alias = getEffectCategoryRouteAlias(categorySlug);
    return alias ? { categorySlug: alias } : null;
  },
  getDetail: ({ categorySlug }) => getEffectCategoryDetail(categorySlug),
  getMetadata: ({ params, detail }) => {
    const name = getEffectCategoryDefinition(params.categorySlug)?.name;
    return {
      title: name ?? msg("Effect category"),
      description: t(msg("Browse {{count}} effects in the {{category}} category."), {
        count: detail ? detail.length : 0,
        category: name ? t(name) : params.categorySlug,
      }),
    };
  },
};

export const loadEffectCategoryRoute = cache((
  categorySlug: string,
  locale: LiveLocale | null = null,
) => locale
  ? loadTaxonomyRoute(
      { ...effectCategoryRouteDescriptor, getDetail: ({ categorySlug: slug }) => getEffectCategoryDetail(slug, locale) },
      { categorySlug },
    )
  : loadTaxonomyRoute(effectCategoryRouteDescriptor, { categorySlug }),
);

type MechanismDetailData = Awaited<ReturnType<typeof getPublicMechanismDetail>>;

const countSubstances = (count: number) => `${count} substance${count === 1 ? "" : "s"}`;

const mechanismRouteDescriptor: TaxonomyRouteDescriptor<"mechanism", MechanismDetailData> = {
  routeFamily: "mechanism",
  getAlias: ({ mechanismSlug }) => movedMechanism(mechanismSlug),
  getDetail: ({ mechanismSlug }) => getPublicMechanismDetail(mechanismSlug),
  getMetadata: ({ detail }) => ({
    title: detail?.definition.name ?? "Mechanism",
    description: detail
      ? `${countSubstances(detail.definition.total)} with this mechanism of action: ${detail.definition.name}.`
      : "Substances by mechanism of action.",
  }),
};

export const loadMechanismRoute = cache((mechanismSlug: string) =>
  loadTaxonomyRoute(mechanismRouteDescriptor, { mechanismSlug }),
);

type MechanismQualifierDetailData = {
  mechanism: NonNullable<MechanismDetailData>;
  qualifier: NonNullable<MechanismDetailData>["qualifiers"][number];
} | null;

async function getMechanismQualifierDetail({
  mechanismSlug,
  qualifierSlug,
}: TaxonomyRouteParams<"mechanismQualifier">): Promise<MechanismQualifierDetailData> {
  const mechanism = await getPublicMechanismDetail(mechanismSlug, qualifierSlug);
  const qualifier = mechanism?.qualifiers.find((entry) => entry.key === qualifierSlug);

  if (!mechanism || !qualifier) {
    return null;
  }

  return { mechanism, qualifier };
}

const mechanismQualifierRouteDescriptor: TaxonomyRouteDescriptor<
  "mechanismQualifier",
  MechanismQualifierDetailData
> = {
  routeFamily: "mechanismQualifier",
  getAlias: ({ mechanismSlug, qualifierSlug }) => {
    const moved = movedMechanism(mechanismSlug, qualifierSlug);
    return moved && { mechanismSlug: moved.mechanismSlug, qualifierSlug: moved.qualifierSlug ?? qualifierSlug };
  },
  getDetail: getMechanismQualifierDetail,
  getMetadata: ({ detail }) => ({
    title: detail
      ? qualifiedMechanismName(detail.mechanism.definition.name, detail.qualifier.key)
      : "Mechanism",
    description: detail
      ? `${countSubstances(detail.qualifier.total)} with this mechanism of action: ${qualifiedMechanismName(detail.mechanism.definition.name, detail.qualifier.key)}.`
      : "Substances by mechanism of action.",
  }),
};

export const loadMechanismQualifierRoute = cache((mechanismSlug: string, qualifierSlug: string) =>
  loadTaxonomyRoute(mechanismQualifierRouteDescriptor, { mechanismSlug, qualifierSlug }),
);
