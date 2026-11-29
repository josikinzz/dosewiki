import { NextResponse } from "next/server";
import { randomUUID } from "node:crypto";

import { protectedRouteOperation } from "@/lib/http/protectedRouteOperation";
import { getPublicDataReadAdapter } from "@server/data/publicData.reads";
import { getDataBackend } from "@server/postgres/runtime/backend";
import { markRetranslationRequested } from "@server/translation/glossary";
import { staleRecordsMentioning } from "@server/translation/glossaryImpact";
import { loadTranslationContext, parseTranslationJobSlug, recordsMentioning, translationJobSlug } from "@server/translation/liveTranslation";
import { enqueueTranslationJobs } from "@server/translation/segmentStore";
import type { RetranslateResponse } from "@/lib/glossary/glossaryApiTypes";
import { GLOSSARY_BODY_MAX_BYTES, glossaryLocaleAccess, parseLocale, parseTerms } from "../glossaryRoutes";

export const runtime = "nodejs";
export const maxDuration = 300;

type RetranslateBody = { locale?: unknown; terms?: unknown };
type ParsedRetranslate = { locale: string; terms: string[] };

export const POST = protectedRouteOperation<RetranslateBody, ParsedRetranslate>({
  auth: "admin",
  rateLimit: "editorHeavyWrite",
  body: { maxBytes: GLOSSARY_BODY_MAX_BYTES, parse: (raw) => ({ locale: parseLocale(raw.locale), terms: parseTerms(raw.terms) }) },
  unexpectedErrorLabel: "Failed to enqueue a scoped retranslation via Next route:",
  unexpectedErrorMessage: "Unable to enqueue the retranslation right now.",
  operation: async ({ body, auth }) => {
    const requestedThrough = Date.now();
    getDataBackend();
    const denied = glossaryLocaleAccess(auth, body.locale);
    if (denied) return denied;

    const context = await loadTranslationContext(body.locale);
    const stale = await staleRecordsMentioning(context, body.terms, async () =>
      (await recordsMentioning(getPublicDataReadAdapter(), body.terms, context.uses)).map((record) => translationJobSlug(record.kind, record.slug)));
    const runId = randomUUID();
    const queued = await enqueueTranslationJobs([body.locale], stale.records, { run: { id: runId, mode: "bulk" } });
    await markRetranslationRequested(body.locale, body.terms, requestedThrough);

    const jobs: RetranslateResponse["jobs"] = {};
    for (const slug of stale.records) {
      const { kind } = parseTranslationJobSlug(slug);
      jobs[kind] = (jobs[kind] ?? 0) + 1;
    }
    const response: RetranslateResponse = {
      ok: true,
      status: "queued",
      requestedAt: requestedThrough,
      locale: body.locale,
      terms: body.terms,
      promptVersion: context.promptVersion,
      segments: stale.segments,
      restamped: 0,
      runId,
      jobs,
      lockedPages: queued.skippedLocked,
    };
    return NextResponse.json(response);
  },
});
