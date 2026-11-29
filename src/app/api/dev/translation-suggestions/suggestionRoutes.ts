import { NextResponse } from "next/server";
import type { RoleSessionGranted } from "@/lib/auth/requireEditorSession";
import { canAccessGlossaryLocale, canOpenProofreadingLocale, canProofreadLocale } from "@/lib/auth/roles";
import { SuggestionError } from "@server/translation/suggestionStore";
import { SuggestionRuleError } from "@server/translation/suggestionRules";
import { workbenchError } from "../translation-workbench/workbenchRoutes";

export function grantOf(auth: RoleSessionGranted) {
  return { role: auth.role, glossaryLocales: auth.session.user.glossaryLocales, proofreadLocales: auth.session.user.proofreadLocales };
}

function refuse(message: string): NextResponse {
  return NextResponse.json({ error: message }, { status: 403 });
}

export function proofreadAccess(auth: RoleSessionGranted, locale: string): NextResponse | null {
  return canProofreadLocale(grantOf(auth), locale)
    ? null
    : refuse(canAccessGlossaryLocale(grantOf(auth), locale)
      ? `You translate ${locale}, so correct the paragraph directly in the Glossary workbench instead of suggesting.`
      : `You are not a proofreader for ${locale}. Ask an admin to add this language.`);
}

export function translatorAccess(auth: RoleSessionGranted, locale: string): NextResponse | null {
  return canAccessGlossaryLocale(grantOf(auth), locale) ? null : refuse(`Only a translator of ${locale} or an admin can decide suggestions for it.`);
}

export function openAccess(auth: RoleSessionGranted, locale: string): NextResponse | null {
  return canOpenProofreadingLocale(grantOf(auth), locale) ? null : refuse(`You are not a proofreader or translator for ${locale}.`);
}

export function suggestionError(error: unknown): NextResponse | null {
  if (error instanceof SuggestionError) return NextResponse.json({ error: error.message, code: error.code, ...error.payload }, { status: error.status });
  if (error instanceof SuggestionRuleError) return NextResponse.json({ error: error.message, code: error.code }, { status: 400 });
  return workbenchError(error);
}
