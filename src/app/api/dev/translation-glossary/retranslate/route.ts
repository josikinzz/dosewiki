import { NextResponse } from "next/server";
import { randomUUID } from "node:crypto";

import { protectedRouteOperation } from "@/lib/http/protectedRouteOperation";
import { JsonBodyError } from "@/lib/http/readJsonBody";
import { getPublicDataReadAdapter } from "@server/data/publicData.reads";
import { getDataBackend } from "@server/postgres/runtime/backend";
import { markRetranslationRequested } from "@server/translation/glossary";
import { staleRecordsMentioning, type StaleMentions } from "@server/translation/glossaryImpact";
import {
  loadTranslationContext,
  parseTranslationJobSlug,
  recordsMentioning,
  TRANSLATION_MODEL,
  TRANSLATION_RECORD_KINDS,
  translationJobSlug,
  type TranslationContext,
} from "@server/translation/liveTranslation";
import { enqueueTranslationJobs } from "@server/translation/segmentStore";
import { checkQueueSpend, queueSpendCheckView, type QueueSpendCheckView } from "@server/translation/translationSpend";
import type { MainRunSpendResponse, RetranslateResponse } from "@/lib/glossary/glossaryApiTypes";
import { GLOSSARY_BODY_MAX_BYTES, glossaryLocaleAccess, parseLocale, parseTerms } from "../glossaryRoutes";

export const runtime = "nodejs";
export const maxDuration = 300;

type RetranslateBody = { locale?: unknown; terms?: unknown; allowLowBalance?: unknown };
type ParsedRetranslate = { locale: string; terms: string[]; allowLowBalance: boolean };

async function staleScope(context: TranslationContext, terms: readonly string[]): Promise<StaleMentions> {
  return staleRecordsMentioning(context, terms, async () =>
    (await recordsMentioning(getPublicDataReadAdapter(), terms, context.uses, context.kinds)).map((record) => translationJobSlug(record.kind, record.slug)));
}

async function spendCheck(context: TranslationContext, stale: StaleMentions, allowLowBalance: boolean): Promise<QueueSpendCheckView> {
  const check = await checkQueueSpend({
    reads: getPublicDataReadAdapter(),
    context,
    kinds: TRANSLATION_RECORD_KINDS,
    slugs: stale.records,
    lockedPages: "skip",
    model: TRANSLATION_MODEL,
    apiKey: process.env.OPENROUTER_API_KEY,
    allowLowBalance,
  });
  return queueSpendCheckView(TRANSLATION_MODEL, check);
}

export const GET = protectedRouteOperation({
  auth: "admin",
  rateLimit: "editorHeavyWrite",
  unexpectedErrorLabel: "Failed to estimate a scoped retranslation via Next route:",
  unexpectedErrorMessage: "Unable to estimate the retranslation right now.",
  operation: async ({ request, auth }) => {
    getDataBackend();
    let locale: string;
    let terms: string[];
    try {
      const params = new URL(request.url).searchParams;
      locale = parseLocale(params.get("locale"));
      terms = parseTerms(params.getAll("term"));
    } catch (error) {
      if (error instanceof JsonBodyError) return NextResponse.json({ error: error.message }, { status: error.status });
      throw error;
    }
    const denied = glossaryLocaleAccess(auth, locale);
    if (denied) return denied;
    const context = await loadTranslationContext(locale);
    const stale = await staleScope(context, terms);
    const response: MainRunSpendResponse = { ok: true, locale, check: await spendCheck(context, stale, false) };
    return NextResponse.json(response);
  },
});

export const POST = protectedRouteOperation<RetranslateBody, ParsedRetranslate>({
  auth: "admin",
  rateLimit: "editorHeavyWrite",
  body: {
    maxBytes: GLOSSARY_BODY_MAX_BYTES,
    parse: (raw) => {
      if (raw.allowLowBalance !== undefined && typeof raw.allowLowBalance !== "boolean") throw new JsonBodyError(400, "allowLowBalance must be true or false.");
      return { locale: parseLocale(raw.locale), terms: parseTerms(raw.terms), allowLowBalance: raw.allowLowBalance === true };
    },
  },
  unexpectedErrorLabel: "Failed to enqueue a scoped retranslation via Next route:",
  unexpectedErrorMessage: "Unable to enqueue the retranslation right now.",
  operation: async ({ body, auth }) => {
    const requestedThrough = Date.now();
    getDataBackend();
    const denied = glossaryLocaleAccess(auth, body.locale);
    if (denied) return denied;

    const context = await loadTranslationContext(body.locale);
    const stale = await staleScope(context, body.terms);
    const check = await spendCheck(context, stale, body.allowLowBalance);
    if (!check.allowed) {
      return NextResponse.json(
        { error: `Not queued: ${check.reason}. Add credits, or tick the override to retranslate anyway.`, code: "TRANSLATION_BALANCE_LOW", check },
        { status: 409 },
      );
    }
    const runId = randomUUID();
    const queued = await enqueueTranslationJobs([body.locale], stale.records, { run: { id: runId, mode: "bulk" } });
    await markRetranslationRequested(body.locale, body.terms, requestedThrough);
    if (check.overridden) console.warn("[translation-glossary] retranslation queued with the balance override", { locale: body.locale, reason: check.reason });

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
      overridden: check.overridden,
    };
    return NextResponse.json(response);
  },
});
