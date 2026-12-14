import { SITE_FLAVOR_CONFIGS } from "@/config/siteFlavor";
import { getCopyBlockDefault } from "@/data/content/copyBlocks";
import { getEffectCategoryDefinition } from "@/data/effectCategoryDefinitions";

type Placement = { label: string; href?: string; detail?: string };

function page(label: string, path: string, effectIndex = false): Placement {
  const site = effectIndex ? SITE_FLAVOR_CONFIGS.effectindex : SITE_FLAVOR_CONFIGS.dosewiki;
  return { label, href: site.defaultSiteUrl + path };
}

const code = page("How dose.wiki is built", "/docs/code");
const how = page("How articles are made", "/docs/how");
const license = page("Licensing and reuse", "/docs/license");
const effects = page("Subjective Effect Index", "/effects");
const substances = page("Substance Index", "/substances");
const reports = page("Trip reports", "/reports");
const replicationsInfo = page("About replications", "/replications/more-info");
const contact = page("Effect Index contact", "/contact", true);
const donate = page("Effect Index donations", "/donate", true);
const discord = page("Effect Index Discord", "/discord", true);
const copyright = page("Effect Index copyright disclaimer", "/copyright-disclaimer", true);
const effectHome = page("Effect Index home", "/", true);

const metadataPages: Record<string, Placement> = {
  "seo-substances-index-description": substances,
  "seo-effects-index-description": effects,
  "seo-replications-description": page("Replications", "/replications"),
  "seo-reports-index-description": reports,
  "seo-contact-description": contact,
  "seo-donate-description": donate,
  "seo-discord-description": discord,
  "seo-copyright-disclaimer-description": copyright,
  "seo-docs-code-description": code,
  "seo-docs-how-description": how,
  "seo-docs-license-description": license,
  "seo-about-coverage-description": page("Coverage", "/about/coverage"),
  "seo-about-feedback-description": page("General feedback", "/about/feedback"),
  "seo-replications-audio-description": page("Audio replications", "/replications/audio"),
  "seo-replications-tutorials-description": page("Replication tutorials", "/replications/tutorials"),
  "seo-replications-more-info-description": replicationsInfo,
  "seo-reports-submit-description": page("Submit a trip report", "/reports/submit"),
  "seo-api-v1-description": page("Public API", "/api/v1"),
  "seo-documentation-style-guide-description": page("Documentation style guide", "/documentation-style-guide"),
  "seo-mantras-description": page("Mantra Vision", "/mantras"),
  "seo-chemical-classes-description": page("Chemical classes", "/chemical-classes"),
};

// Only match known catalogue keys with a corresponding page or shared renderer.
// A group name (or a key that happens to resemble a path) isn't evidence of use.
export function copyPlacement(key: string): Placement | null {
  const definition = getCopyBlockDefault(key);
  if (!definition) return null;
  if (metadataPages[key]) return { ...metadataPages[key], detail: "page metadata" };
  if (key === "home-hero-tagline") {
    return { ...page("dose.wiki home", "/"), detail: "hero tagline, page metadata and social previews" };
  }
  if (key === "home-hero-tagline-effect-index") {
    return { ...effectHome, detail: "page metadata and social previews" };
  }
  if (key.startsWith("effect-index-home-")) return effectHome;
  if (key.startsWith("about-")) {
    return definition.flavor === "effect-index" ? page("About Effect Index", "/about", true) : page("About dose.wiki", "/about");
  }
  if (key.startsWith("docs-code-")) return code;
  if (key.startsWith("docs-how-")) return how;
  if (key.startsWith("docs-license-")) return license;
  if (key.startsWith("china-statement-")) return page("Statement to FreeODwiki", "/china");
  if (key.startsWith("not-found-")) return { label: "Missing pages (404)" };
  if (key.startsWith("unauthorized-")) return { label: "Editor access denied page" };
  if (key.startsWith("substances-category-")) return { ...substances, detail: "category definition" };
  if (definition.group === "Substance articles") return { label: "Substance articles", detail: definition.label };
  if (key.startsWith("effects-index-intro-") || key.startsWith("effects-index-tab-")) return effects;
  if (key.startsWith("effects-category-")) {
    const category = getEffectCategoryDefinition(key.slice("effects-category-".length));
    if (category) return {
      ...page(category.name, "/effects/category/" + category.slug),
      detail: "category description and structured data",
    };
  }
  if (key.startsWith("empty-effects-")) return { ...effects, detail: "empty state" };
  if (key.startsWith("empty-reports-")) return { ...reports, detail: "empty state" };
  if (key.startsWith("empty-articles-")) return { ...page("Articles", "/articles"), detail: "empty state" };
  if (key.startsWith("empty-blog-")) return { ...page("Blog", "/blog"), detail: "empty state" };
  if (key === "replications-intro" || key === "replications-fair-use-notice") return replicationsInfo;
  if (key === "contact-intro-effect-index") return contact;
  if (key === "donate-intro-effect-index") return donate;
  if (key === "copyright-disclaimer-body-effect-index") return copyright;
  if (key === "discord-intro-effect-index" || key === "discord-rules-effect-index") return discord;
  return null;
}
