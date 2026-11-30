import { permanentRedirect } from "next/navigation";
import { glossaryHref } from "@/features/language-glossary/glossaryRoutes";
import { buildPublicPageMetadata, PUBLIC_SITE } from "@server/next/publicSite";
import { glossaryAlternateTypes } from "@/lib/glossary/glossaryMachineAccess";
import { GlossaryRoute } from "@/features/language-glossary/GlossaryRoute";
import { msg } from "@/i18n/messages";
import { translateMessage } from "@/i18n/serverMessages";

export async function generateMetadata({
  searchParams,
}: {
  searchParams: Promise<{ locale?: string }>;
}) {
  const locale = (await searchParams).locale ?? "en";
  const metadata = buildPublicPageMetadata({
    title: translateMessage(locale, msg("Glossary")),
    description: translateMessage(
      locale,
      locale === "en"
        ? msg("The fixed vocabulary of this site: what each term means here and, on a translated mirror, how it is rendered.")
        : msg("Help translate dose.wiki. Click any term to suggest a translation. A person reviews every suggestion before anything changes."),
    ),
    route: { family: "glossary" },
    noIndex: locale !== "en",
  });
  return {
    ...metadata,
    alternates: { ...metadata.alternates, types: glossaryAlternateTypes(PUBLIC_SITE.url, locale) },
  };
}

export default async function GlossaryPage({
  searchParams,
}: {
  searchParams: Promise<{ locale?: string }>;
}) {
  const locale = (await searchParams).locale ?? "en";
  const destination = glossaryHref(locale);
  if (destination.startsWith("https://")) permanentRedirect(destination);
  return GlossaryRoute({ locale });
}
