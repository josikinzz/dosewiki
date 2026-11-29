import { JsonBodyError } from "@/lib/http/readJsonBody";
import { isPublicLocaleCode } from "@/i18n/localeRegistry.mjs";
import { TRANSLATION_RECORD_KINDS, type TranslationRecordKind } from "@server/translation/liveTranslation";
import type { PublicationTarget } from "@server/next/publicationWire";
import { parseLocale } from "../translation-glossary/glossaryRoutes";

export function parseReviewLocation(raw: Record<string, unknown>): { locale: string; kind: TranslationRecordKind; slug: string } {
  const kind = raw.kind as TranslationRecordKind;
  if (!(TRANSLATION_RECORD_KINDS as readonly unknown[]).includes(kind))
    throw new JsonBodyError(400, `Choose a kind of page: ${TRANSLATION_RECORD_KINDS.join(", ")}.`);
  if (typeof raw.slug !== "string" || !raw.slug.trim() || raw.slug.length > 300)
    throw new JsonBodyError(400, "Choose a page slug.");
  return { locale: parseLocale(raw.locale), kind, slug: raw.slug };
}

export function reviewPublicationTargets(kind: TranslationRecordKind, slug: string, locale: string): PublicationTarget[] {
  if (kind === "article") return isPublicLocaleCode(locale) ? [{ kind: "article-translation", slug, locale }] : [];
  if (kind === "profile") return [{ kind: "contributor", slug }, { kind: "about" }];
  return [{ kind, slug }];
}
