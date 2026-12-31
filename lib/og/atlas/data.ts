import type { Nodes } from "mdast";
import { fromMarkdown } from "mdast-util-from-markdown";
import { getTripReportExcerpt } from "../../../src/types/tripReport";
import { localizedSubstanceName } from "../../../src/i18n/substanceNames";
import { substanceIconName, effectIconName } from "../../../src/utils/josieIcons";
import {
  getPublicEffectBySlug,
  getPublicReportBySlug,
  getPublicContributorByKey,
  getPublicContributorIdentity,
} from "../../data/publicData";
import {
  getLocalizedPublicEffectPage,
  getLocalizedPublicReportPage,
} from "../../translation/localizedRecords";
import { loadSubstanceMetadataRoute } from "../../next/routeLoaders.substances";
import {
  loadArticleRoute,
  loadWritingBlogPostRoute,
} from "../../next/routeLoaders.publications";
import { loadContributorIdentityRoute } from "../../next/routeLoaders.contributors";
import { loadReplicationRoute } from "../../next/routeLoaders.replications";
import {
  loadCategoryMetadataRoute,
  loadMechanismRoute,
  loadMechanismQualifierRoute,
} from "../../next/routeLoaders.taxonomy";
import { loadChemicalClassDetailRoute } from "../../next/routeLoaders.chemicalClasses";
import { getEffectCategoryDefinition } from "../../../src/data/effectCategoryDefinitions";
import { effectCategoryCopyKey } from "../../next/effectCategoryCopy";
import { getCategoryDefinitions } from "../../next/categoryDefinitions";
import { getCopyByKeys } from "../../next/copyBlocks";
import { getGalleryBrowseIndex } from "../../next/galleryBrowseIndex";
import {
  resolveArtistPageProfileKey,
  resolveGalleryFocus,
} from "../../../src/features/replications/galleryFocus";
import { buildMetadataDescription } from "../../next/publicRouteViewModels";
import { LIVE_LOCALES, readerLocale } from "../../next/localeHostPolicy";
import { translateMessage } from "../../../src/i18n/serverMessages";
import { type UiLocale } from "../../../src/i18n/messages";
import { catalogIconSlug } from "../../../src/utils/josieIconCatalog";
import { getChemicalClassIcon } from "../../../src/data/config/categoryIcons";
import readerPages from "./readerPages.json";
import type { Card } from "./render";

const pages: Record<string, Record<string, Card>> = readerPages;

function markdownText(node: Nodes): string {
  if (node.type === "break") return " ";
  if (node.type === "image" || node.type === "imageReference") return node.alt ?? "";
  if (node.type === "html") return "";
  if ("value" in node) return node.value;
  if (!("children" in node)) return "";
  const block = ["root", "blockquote", "list", "listItem"].includes(node.type);
  return node.children.map(markdownText).join(block ? " " : "");
}

export function effectExcerpt(
  record: {
    summary?: string | null;
    description_raw?: string | null;
    long_summary_raw?: string | null;
    analysis_raw?: string | null;
  },
  locale: string,
) {
  if (record.summary?.trim()) return buildMetadataDescription(record.summary);
  const source = [
    record.description_raw,
    record.long_summary_raw,
    record.analysis_raw,
  ].find((s) => s?.trim());
  if (!source) return "";
  const sentences = new Intl.Segmenter(locale, { granularity: "sentence" });
  const segments = sentences.segment(buildMetadataDescription(source));
  return segments.containing(0)?.segment.trim() ?? "";
}

// Only published page identities can select copy, drawings and media. No text
// or image source is accepted from the caller.
export async function loadCard(
  code: UiLocale,
  parts: string[],
): Promise<Card | null> {
  const locale =
    readerLocale(code) ??
    Object.values(LIVE_LOCALES).find((x) => x.code === code) ??
    null;
  const [family, slug, child] = parts;
  const path = "/" + parts.join("/");
  const page = pages[code]?.[path === "/home" ? "/" : path];
  if (page) return page;
  const t = (value: string) => translateMessage(code, value);
  const tag = (i: number) =>
    pages[code]?.["/"].labels?.[i] ??
    t(["Substances", "Effects", "Reports", "Replications"][i]);
  if (path === "/about/icons")
    return {
      title: "Icon library",
      body: "Every dose.wiki icon in one place: substances, drug classes, receptors, routes and interface symbols, free to download as SVG.",
      art: "effects",
    };
  if (path === "/feedback")
    return {
      title: "Reader feedback log",
      body: "Anonymized summaries of reader feedback on dose.wiki and what editors did about each item.",
      art: "changes",
    };
  if (
    parts.length === 1 ||
    ((family === "changes" || family === "feedback") && parts.length === 2)
  ) {
    const key = slug ?? family;
    const result = await loadSubstanceMetadataRoute(key, locale);
    if (result.kind !== "ok") return null;
    const title = localizedSubstanceName(code, key, result.metadata.title);
    return {
      title,
      body: result.metadata.description,
      art: "orbital",
      tag:
        family === "feedback"
          ? "Reader feedback log"
          : slug
            ? t("Recent changes")
            : tag(0),
      icon: substanceIconName(key) ?? "substance:" + key,
    };
  }
  if (parts.length === 3 && family === "effects" && slug === "category") {
    const definition = getEffectCategoryDefinition(child);
    if (!definition) return null;
    const key = effectCategoryCopyKey(child);
    const copy = await getCopyByKeys([key]);
    const description = copy.text(key) || definition.description;
    const translated = t(description);
    const body = code !== "en" && translated === description
      ? t(definition.description)
      : translated;
    return {
      art: "icon1",
      title: t(definition.name),
      body: markdownText(fromMarkdown(body)),
      tag: tag(1),
      icon: effectIconName("category/" + child) ?? "lucide:eye",
    };
  }
  if (parts.length === 3 && family === "replications" && slug === "artist") {
    const index = await getGalleryBrowseIndex("en");
    const focus = resolveGalleryFocus(
      { kind: "artist", key: child },
      index.rows,
      { effects: index.effects, contributorDirectory: index.directory },
    );
    if (!focus) return null;
    const key = resolveArtistPageProfileKey(focus.group, index.directory);
    const [identity, profile] = key
      ? await Promise.all([
          getPublicContributorIdentity(key),
          getPublicContributorByKey(key),
        ])
      : [null, null];
    return {
      title: focus.label,
      body: key ? "@" + key : undefined,
      tag: tag(3),
      art: "portrait",
      media: identity?.avatar_url ?? profile?.avatarUrl,
    };
  }
  if (family === "mechanism" && code === "en") {
    const result = child
      ? await loadMechanismQualifierRoute(slug, child)
      : await loadMechanismRoute(slug);
    if (result.kind !== "ok") return null;
    const target = slug
      .split("-")
      .map((_, i, a) => "target:" + a.slice(0, a.length - i).join("-"))
      .find((name) => catalogIconSlug(name));
    return {
      title: result.metadata.title,
      body: result.metadata.description,
      art: "icon3",
      icon: target ?? "lucide:layers",
      tag: tag(0),
    };
  }
  if (parts.length !== 2) return null;
  switch (family) {
    case "category": {
      const group = pages[code]?.["/substances/group/" + slug];
      if (group) return { ...group, tag: tag(0) };
      const result = await loadCategoryMetadataRoute(slug);
      if (result.kind !== "ok") return null;
      const copy = await getCopyByKeys(["substances-category-" + slug]);
      const definition = getCategoryDefinitions(copy)[slug]?.definition;
      return {
        title: t(result.metadata.title),
        body: t(definition || result.metadata.description),
        art: "icon1",
        icon: "class:" + slug,
        tag: tag(0),
      };
    }
    case "chemical-classes": {
      const result = await loadChemicalClassDetailRoute(slug);
      if (result.kind !== "ok") return null;
      return {
        title: t(result.detail.label),
        body: result.detail.description
          ? t(result.detail.description)
          : undefined,
        art: "orbital",
        tag: t("Chemical Classes"),
        icon:
          getChemicalClassIcon(result.detail.label) ?? "chemical-class:" + slug,
      };
    }
    case "articles":
    case "blog": {
      const result =
        family === "articles"
          ? await loadArticleRoute(slug, locale)
          : await loadWritingBlogPostRoute(slug);
      if (result.kind !== "ok") return null;
      return {
        title: result.metadata.title,
        body: result.metadata.description,
        art: "articles",
        tag: t(family === "blog" ? "Blog" : "Articles"),
      };
    }
    case "effects": {
      const effect = locale
        ? (await getLocalizedPublicEffectPage(slug, code))?.record
        : await getPublicEffectBySlug(slug);
      if (!effect) return null;
      return {
        title: effect.name,
        body: effectExcerpt(effect, code),
        art: "effect",
        icon: catalogIconSlug("effect:" + slug)
          ? "effect:" + slug
          : "lucide:eye",
        tag: tag(1),
      };
    }
    case "reports": {
      const report = locale
        ? (await getLocalizedPublicReportPage(slug, code))?.record
        : await getPublicReportBySlug(slug);
      if (!report) return null;
      return {
        title: report.title,
        body: buildMetadataDescription(report.introduction?.trim() || getTripReportExcerpt(report)),
        art: "report",
        tag: tag(2),
      };
    }
    case "replications": {
      const result = await loadReplicationRoute(slug, locale);
      if (result.kind !== "ok") return null;
      const work = result.pageProps.replication;
      return {
        title: work.title,
        body: work.artist ?? result.pageProps.effectName ?? undefined,
        art: "icon2",
        icon: "lucide:eye",
        tag: tag(3),
        media:
          work.motion_poster_url ||
          work.preview_url ||
          work.thumbnail_url ||
          work.url,
      };
    }
    case "contributors": {
      const result = await loadContributorIdentityRoute(slug, locale);
      if (result.kind !== "ok") return null;
      return {
        title: result.metadata.title,
        body: "@" + slug,
        art: "portrait",
        media: result.deliveredIdentity?.avatar_url ?? result.profile.avatarUrl,
      };
    }
    default:
      return null;
  }
}
