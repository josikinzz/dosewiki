import { buildPublicPageMetadata, PUBLIC_SITE } from "@server/next/publicSite";
import { glossaryAlternateTypes } from "@/lib/glossary/glossaryMachineAccess";
import { GlossaryRoute } from "@/features/language-glossary/GlossaryRoute";
import { msg } from "@/i18n/messages";
import { setRequestLocale, t } from "@/i18n/server";

export const revalidate = 60;

export function generateMetadata() {
  setRequestLocale("ru");
  const metadata = buildPublicPageMetadata({
    title: t(msg("Glossary")),
    description: t(
      msg(
        "Help translate dose.wiki. Click any term to suggest a translation. A person reviews every suggestion before anything changes.",
      ),
    ),
    route: { family: "glossary" },
  });
  return {
    ...metadata,
    alternates: { ...metadata.alternates, types: glossaryAlternateTypes(PUBLIC_SITE.url, "ru") },
  };
}

export default async function LocalizedGlossaryPage() {
  setRequestLocale("ru");
  return GlossaryRoute({ locale: "ru" });
}
