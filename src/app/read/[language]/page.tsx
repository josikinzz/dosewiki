import { readPublicLanguageDirectory } from "@server/translation/publicGlossary";
import { SITE_FLAVOR_CONFIG } from "@/config/siteFlavor";
import { t } from "@/i18n/server";
import { readerParams, type ReaderProps } from "./reader";
import { buildHomeQuickLinks } from "@/app/_components/homeQuickLinks";
import { HomeExperience } from "@/app/_components/HomeExperience";
import { flavoredCopyKey, flavoredCopyText, getCopyByKeys } from "@server/next/copyBlocks";
import { buildSiteUrl } from "@server/next/publicSite";

export async function generateMetadata({ params }: ReaderProps) {
  await readerParams(params);
  const copy = await getCopyByKeys([flavoredCopyKey("home-hero-tagline")]);
  const description = t(flavoredCopyText(copy, "home-hero-tagline", SITE_FLAVOR_CONFIG.description));
  return {
    title: SITE_FLAVOR_CONFIG.homeTitle,
    description,
    alternates: { canonical: buildSiteUrl("/") },
  };
}

export default async function LocalizedHomePage({ params }: ReaderProps) {
  await readerParams(params);
  const [copy, languages] = await Promise.all([
    getCopyByKeys([flavoredCopyKey("home-hero-tagline")]),
    readPublicLanguageDirectory(),
  ]);

  return (
    <HomeExperience
      languages={languages}
      quickLinks={buildHomeQuickLinks().map((link) => ({ ...link, label: t(link.label) }))}
      copy={{
        tagline: t(flavoredCopyText(copy, "home-hero-tagline", SITE_FLAVOR_CONFIG.description)),
      }}
    />
  );
}
