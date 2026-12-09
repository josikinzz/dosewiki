import { buildPublicPageMetadata, PUBLIC_SITE } from "@server/next/publicSite";
import { glossaryAlternateTypes } from "@/lib/glossary/glossaryMachineAccess";
import { GlossaryRoute } from "@/features/language-glossary/GlossaryRoute";
import { msg } from "@/i18n/messages";
import { translateMessage } from "@/i18n/serverMessages";

export const revalidate = 60;

export function generateMetadata() {
  const metadata = buildPublicPageMetadata({
    title: translateMessage("en", msg("Glossary")),
    description: translateMessage(
      "en",
      msg("The fixed vocabulary of this site: what each term means here and, on a translated mirror, how it is rendered."),
    ),
    route: { family: "glossary" },
    noIndex: false,
  });
  return {
    ...metadata,
    alternates: { ...metadata.alternates, types: glossaryAlternateTypes(PUBLIC_SITE.url, "en") },
  };
}

export default function GlossaryPage() {
  return GlossaryRoute({ locale: "en" });
}
