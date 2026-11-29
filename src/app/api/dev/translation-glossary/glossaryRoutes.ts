import { NextResponse } from "next/server";

import { JsonBodyError } from "@/lib/http/readJsonBody";
import {
  approvedGlossaryLocales,
  canAccessGlossaryLocale,
} from "@/lib/auth/roles";
import type { RoleSessionGranted } from "@/lib/auth/requireEditorSession";
import { GlossaryCollisionError, pendingRetranslation } from "@server/translation/glossary";
import { SegmentStampUpgradeError, segmentStampUpgradePayload, TranslationReviewError } from "@server/translation/reviewStore";
import { parseReviewReason, type ReviewReason } from "@server/translation/reviewReason";
import type { GlossaryReviewRow } from "@server/translation/glossaryReview";
import { MATCH_CASE_OPTIONS, type MatchCase } from "@server/translation/glossaryDetails";
import { TRANSLATION_LOCALE_CODES } from "@server/translation/liveTranslation";
import type { GlossaryDetailsPatch, GlossaryRowPatch } from "@/lib/glossary/glossaryApiTypes";

export const GLOSSARY_BODY_MAX_BYTES = 64 * 1024;

const MAX_TERM_LENGTH = 200;
const MAX_TARGET_LENGTH = 400;
const MAX_TERMS_PER_REQUEST = 1000;

export function parseLocale(raw: unknown): string {
  const locale = typeof raw === "string" ? raw.trim() : "";
  if (!TRANSLATION_LOCALE_CODES.includes(locale)) {
    throw new JsonBodyError(
      400,
      `Unknown locale. Known: ${TRANSLATION_LOCALE_CODES.join(", ")}.`,
    );
  }
  return locale;
}

export function glossaryLocaleAccess(
  auth: RoleSessionGranted,
  locale: string,
): NextResponse | null {
  if (
    canAccessGlossaryLocale(
      { role: auth.role, glossaryLocales: auth.session.user.glossaryLocales },
      locale,
    )
  )
    return null;
  const allowedLocales = glossaryAccessibleLocales(auth);
  return NextResponse.json(
    {
      error: allowedLocales.length
        ? `You are not approved to access the ${locale} translation glossary. You can open ${allowedLocales.join(", ")}; ask an admin to assign another language.`
        : `You are not approved to access the ${locale} translation glossary. Ask an admin to assign this language.`,
      code: "GLOSSARY_LOCALE_DENIED",
      locale,
      allowedLocales,
    },
    { status: 403 },
  );
}

export function glossaryAccessibleLocales(auth: RoleSessionGranted): string[] {
  return approvedGlossaryLocales({
    role: auth.role,
    glossaryLocales: auth.session.user.glossaryLocales,
  });
}

export function parseTerm(raw: unknown): string {
  const term = typeof raw === "string" ? raw.trim() : "";
  if (!term || term.length > MAX_TERM_LENGTH) {
    throw new JsonBodyError(400, "A glossary term is required.");
  }
  return term;
}

export function parseTerms(raw: unknown): string[] {
  if (
    !Array.isArray(raw) ||
    raw.length === 0 ||
    raw.length > MAX_TERMS_PER_REQUEST
  ) {
    throw new JsonBodyError(400, `Pass 1 to ${MAX_TERMS_PER_REQUEST} terms.`);
  }
  return [...new Set(raw.map(parseTerm))];
}

export function parseTarget(raw: unknown): string {
  const target = typeof raw === "string" ? raw.trim() : "";
  if (!target || target.length > MAX_TARGET_LENGTH) {
    throw new JsonBodyError(400, "A non-empty target rendering is required.");
  }
  return target;
}

export type GlossaryDetailsBody = GlossaryDetailsPatch;

export function parseGlossaryDetails(raw: {
  variants?: unknown;
  usageNote?: unknown;
  reference?: unknown;
  labelOnly?: unknown;
  matchCase?: unknown;
}): GlossaryDetailsBody | undefined {
  const details: GlossaryDetailsBody = {};
  if (raw.variants !== undefined) {
    if (!Array.isArray(raw.variants) || raw.variants.some((value) => typeof value !== "string"))
      throw new JsonBodyError(400, "Accepted variants must be a list of text values.");
    details.variants = raw.variants as string[];
  }
  for (const key of ["usageNote", "reference"] as const) {
    if (raw[key] === undefined) continue;
    if (typeof raw[key] !== "string")
      throw new JsonBodyError(400, `${key === "usageNote" ? "The usage note" : "The source"} must be text.`);
    details[key] = raw[key] as string;
  }
  if (raw.labelOnly !== undefined) {
    if (typeof raw.labelOnly !== "boolean")
      throw new JsonBodyError(400, "Label only must be true or false.");
    details.labelOnly = raw.labelOnly;
  }
  if (raw.matchCase !== undefined) {
    if (!MATCH_CASE_OPTIONS.includes(raw.matchCase as MatchCase))
      throw new JsonBodyError(400, "Letter case must be auto, exact or any.");
    details.matchCase = raw.matchCase as MatchCase;
  }
  return Object.keys(details).length ? details : undefined;
}

export function parseGlossaryReason(raw: unknown, maxNote = 1000): ReviewReason | undefined {
  if (raw === undefined || (typeof raw === "string" && !raw.trim())) return undefined;
  const reason = parseReviewReason(raw);
  if (!reason || reason.note.length > maxNote)
    throw new JsonBodyError(400, `Choose a reason kind; a note is at most ${maxNote} characters.`);
  return reason;
}

export function parseCollisionConfirmation(raw: unknown): string | undefined {
  if (raw === undefined) return undefined;
  if (typeof raw !== "string" || !/^[a-f0-9]{64}$/.test(raw)) {
    throw new JsonBodyError(400, "Invalid shared-rendering confirmation.");
  }
  return raw;
}

export function parsePromptVersion(raw: unknown): string {
  if (typeof raw !== "string" || !/^[A-Za-z0-9._:-]{1,128}$/.test(raw))
    throw new JsonBodyError(400, "Refresh the glossary before polling its progress.");
  return raw;
}

export function parseExpectedRevision(raw: unknown): string {
  if (typeof raw !== "string" || !/^\d+:\d+$/.test(raw))
    throw new JsonBodyError(
      400,
      "Reload the glossary before saving or approving this revision.",
    );
  return raw;
}

export function parseExpectedRevisions(
  raw: unknown,
  terms: string[],
): Record<string, string> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw))
    throw new JsonBodyError(400, "Expected revisions are required.");
  return Object.fromEntries(
    terms.map((term) => [
      term,
      parseExpectedRevision((raw as Record<string, unknown>)[term]),
    ]),
  );
}

export function segmentStampUpgradeResponse(error: unknown, context?: { auth: RoleSessionGranted }): NextResponse | null {
  if (!(error instanceof SegmentStampUpgradeError)) return null;
  return NextResponse.json(segmentStampUpgradePayload(error, context?.auth.role === "admin"), { status: error.status });
}

export function glossaryCollisionResponse(error: unknown, context?: { auth: RoleSessionGranted }): NextResponse | null {
  const upgrade = segmentStampUpgradeResponse(error, context);
  if (upgrade) return upgrade;
  if (error instanceof TranslationReviewError)
    return NextResponse.json(
      { error: error.message, code: error.code },
      { status: error.status },
    );
  if (!(error instanceof GlossaryCollisionError)) return null;
  return NextResponse.json(
    {
      error: error.message,
      collisions: error.collisions,
      collisionConfirmation: error.collisionConfirmation,
    },
    { status: 409 },
  );
}

export function glossaryRowPatch(rows: readonly GlossaryReviewRow[], terms: readonly string[]): GlossaryRowPatch {
  const written = new Set(terms);
  return {
    rows: rows.filter((row) => written.has(row.term)),
    pending: pendingRetranslation(rows.map((row) => ({ ...row, status: row.approved_target === null ? ("draft" as const) : ("approved" as const) }))),
  };
}
