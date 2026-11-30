import { NextResponse } from "next/server";

import { protectedRouteOperation } from "@/lib/http/protectedRouteOperation";
import { getDataBackend } from "@server/postgres/runtime/backend";
import { mutateGlossaryReview } from "@server/translation/glossaryReview";
import { readGlossaryRows } from "@server/translation/glossary";
import { queueApprovedTerms } from "@server/translation/glossaryImpact";
import { warmInboxFindings } from "@server/translation/reviewInboxFindings";
import {
  GLOSSARY_BODY_MAX_BYTES,
  glossaryCollisionResponse,
  glossaryLocaleAccess,
  glossaryRowPatch,
  parseCollisionConfirmation,
  parseLocale,
  parseTerms,
  parseExpectedRevisions,
  parseGlossaryReason,
} from "../glossaryRoutes";
import type { ReviewReason } from "@server/translation/reviewReason";

export const runtime = "nodejs";

type ApproveBody = {
  locale?: unknown;
  terms?: unknown;
  expectedRevisions?: unknown;
  reason?: unknown;
  collisionConfirmation?: unknown;
};
type ParsedApprove = {
  locale: string;
  terms: string[];
  expectedRevisions: Record<string, string>;
  reason?: ReviewReason;
  collisionConfirmation?: string;
};

export const POST = protectedRouteOperation<ApproveBody, ParsedApprove>({
  auth: "translator",
  rateLimit: "editorSmallWrite",
  body: {
    maxBytes: GLOSSARY_BODY_MAX_BYTES,
    parse: (raw) => ({
      locale: parseLocale(raw.locale),
      terms: parseTerms(raw.terms),
      expectedRevisions: parseExpectedRevisions(
        raw.expectedRevisions,
        parseTerms(raw.terms),
      ),
      reason: parseGlossaryReason(raw.reason),
      collisionConfirmation: parseCollisionConfirmation(
        raw.collisionConfirmation,
      ),
    }),
  },
  mapError: glossaryCollisionResponse,
  unexpectedErrorLabel: "Failed to approve glossary terms via Next route:",
  unexpectedErrorMessage: "Unable to approve those glossary terms right now.",
  operation: async ({ actorEmail, body, auth }) => {
    getDataBackend();
    const denied = glossaryLocaleAccess(auth, body.locale);
    if (denied) return denied;
    const before = await readGlossaryRows(body.locale);
    const rows = await mutateGlossaryReview(
      body.locale,
      body.terms.map((term) => ({
        term,
        action: "approve" as const,
        expectedRevision: body.expectedRevisions[term],
      })),
      actorEmail,
      body.collisionConfirmation,
      body.reason,
    );
    const approved = body.terms;
    const retranslation = await queueApprovedTerms(body.locale, before, approved);
    warmInboxFindings(body.locale);
    return NextResponse.json({ ok: true, locale: body.locale, approved, retranslation, ...glossaryRowPatch(rows, approved) });
  },
});
