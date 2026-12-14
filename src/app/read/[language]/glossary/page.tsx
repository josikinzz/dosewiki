import { readerParams, type ReaderProps } from "../reader";
import { buildPublicPageMetadata, PUBLIC_SITE } from "@server/next/publicSite";
import { glossaryAlternateTypes } from "@/lib/glossary/glossaryMachineAccess";
import { GlossaryRoute } from "@/features/language-glossary/GlossaryRoute";
import { msg } from "@/i18n/messages";
import { t } from "@/i18n/server";

export async function generateMetadata({ params }: ReaderProps) {
  const { locale } = await readerParams(params);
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
    alternates: { ...metadata.alternates, types: glossaryAlternateTypes(PUBLIC_SITE.url, locale.code) },
  };
}

export default async function LocalizedGlossaryPage({ params }: ReaderProps) {
  const { locale } = await readerParams(params);
  return GlossaryRoute({ locale: locale.code });
}
