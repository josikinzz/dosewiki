import { notFound, permanentRedirect } from "next/navigation";
import { glossaryLanguage } from "@/features/language-glossary/languageGlossary";
import { glossaryHref } from "@/features/language-glossary/glossaryRoutes";
import { GlossaryRoute } from "@/features/language-glossary/GlossaryRoute";
import { buildPublicPageMetadata, PUBLIC_SITE } from "@server/next/publicSite";
import { glossaryAlternateTypes } from "@/lib/glossary/glossaryMachineAccess";
import { msg } from "@/i18n/messages";
import { translateMessage } from "@/i18n/serverMessages";
import { renderEditorOnRequest, routeStaticParams, EDITOR_DYNAMIC_PROBE } from "@server/next/staticParams";

export const revalidate = 60;
export const dynamicParams = true;

export function generateStaticParams() {
  return routeStaticParams({ locale: EDITOR_DYNAMIC_PROBE }, () => []);
}

type GlossaryLocalePageProps = {
  params: Promise<{ locale: string }>;
};

function rendersInPlace(locale: string) {
  return Boolean(glossaryLanguage(locale)) && glossaryHref(locale).startsWith("/glossary?");
}

export async function generateMetadata({ params }: GlossaryLocalePageProps) {
  await renderEditorOnRequest();
  const { locale } = await params;
  if (!rendersInPlace(locale)) return {};
  const metadata = buildPublicPageMetadata({
    title: translateMessage(locale, msg("Glossary")),
    description: translateMessage(
      locale,
      msg("Help translate dose.wiki. Click any term to suggest a translation. A person reviews every suggestion before anything changes."),
    ),
    route: { family: "glossary" },
    socialLocale: locale,
    noIndex: true,
  });
  return {
    ...metadata,
    alternates: { ...metadata.alternates, types: glossaryAlternateTypes(PUBLIC_SITE.url, locale) },
  };
}

export default async function Page({ params }: GlossaryLocalePageProps) {
  await renderEditorOnRequest();
  const { locale } = await params;
  if (locale !== "en" && !glossaryLanguage(locale)) notFound();
  if (!rendersInPlace(locale)) permanentRedirect(glossaryHref(locale));
  return GlossaryRoute({ locale });
}
