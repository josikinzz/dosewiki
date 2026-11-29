import { NextResponse } from "next/server";
import type { PublicationTarget } from "@server/next/publicationWire";
import { TranslationCreditError } from "@server/translation/translationCredit";

export const TRANSLATION_CREDIT_TARGETS: readonly PublicationTarget[] = [{ kind: "translation-credits" }];

export function creditError(error: unknown): NextResponse | null {
  return error instanceof TranslationCreditError ? NextResponse.json({ error: error.message, code: error.code }, { status: error.status }) : null;
}
