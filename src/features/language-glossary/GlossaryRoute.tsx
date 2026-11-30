import { notFound } from "next/navigation";
import {
  readPublicLanguageGlossary,
  readPublicReferenceGlossary,
} from "@server/translation/publicGlossary";
import { getPublicTranslationCredits } from "@server/data/publicData";
import { glossaryUiCatalogFor } from "@/i18n/serverMessages";
import { UiLocaleProvider, UiMessagesProvider } from "@/i18n/client";
import { parseUiLocale } from "@/i18n/messages";
import { LanguageGlossaryPage } from "./LanguageGlossaryPage";
import {
  initialGlossaryRows,
  needsHumanReview,
  type PublicGlossaryEntry,
} from "./languageGlossary";

function glossarySummary(entries: readonly PublicGlossaryEntry[], reference: boolean) {
  const initialEntries = initialGlossaryRows(entries, reference);
  return {
    initialEntries,
    complete: reference && initialEntries.length === entries.length,
    total: entries.length,
    checked: entries.filter((entry) => !needsHumanReview(entry)).length,
  };
}

export async function GlossaryRoute({ locale = "en" }: { locale?: string }) {
  if (locale === "en") {
    return (
      <LanguageGlossaryPage
        reference
        language={{
          code: "en",
          name: "English",
          nativeName: "English",
          direction: "ltr",
        }}
        {...glossarySummary(await readPublicReferenceGlossary(), true)}
      />
    );
  }
  const [page, credits] = await Promise.all([
    readPublicLanguageGlossary(locale, { examples: false }),
    getPublicTranslationCredits(locale),
  ]);
  if (!page) notFound();
  return (
    <UiMessagesProvider locale={locale} messages={glossaryUiCatalogFor(locale)}>
      <UiLocaleProvider locale={parseUiLocale(locale)}>
        <div lang={locale} dir={page.language.direction}>
          <LanguageGlossaryPage
            language={page.language}
            credits={credits}
            {...glossarySummary(page.entries, false)}
          />
        </div>
      </UiLocaleProvider>
    </UiMessagesProvider>
  );
}
