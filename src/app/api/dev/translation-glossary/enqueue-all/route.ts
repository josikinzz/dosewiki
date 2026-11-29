import { NextResponse } from "next/server";
import { randomUUID } from "node:crypto";

import { protectedRouteOperation } from "@/lib/http/protectedRouteOperation";
import { JsonBodyError } from "@/lib/http/readJsonBody";
import type { MainRunSpendResponse } from "@/lib/glossary/glossaryApiTypes";
import { getPublicDataReadAdapter } from "@server/data/publicData.reads";
import { getDataBackend } from "@server/postgres/runtime/backend";
import { glossaryLocales, markRetranslationRequested } from "@server/translation/glossary";
import {
  loadTranslationContext,
  TRANSLATION_MODEL,
  TRANSLATION_RECORD_KINDS,
  type TranslationRecordKind,
} from "@server/translation/liveTranslation";
import { checkQueueSpend, queueSpendCheckView, type QueueSpendCheckView } from "@server/translation/translationSpend";
import { enqueueTranslationJobs } from "@server/translation/segmentStore";
import { publicJobSlugs } from "@server/translation/segmentDemand";
import { GLOSSARY_BODY_MAX_BYTES, glossaryLocaleAccess, parseLocale } from "../glossaryRoutes";

export const runtime = "nodejs";
export const maxDuration = 300;

type EnqueueAllBody = { locale?: unknown; allowLowBalance?: unknown };
type ParsedEnqueueAll = { locale: string; allowLowBalance: boolean };

async function glossaryNotReady(locale: string): Promise<NextResponse | null> {
  const summary = (await glossaryLocales()).find((entry) => entry.locale === locale);
  if (!summary || summary.approved === 0) {
    return NextResponse.json({ error: `${locale} has no approved glossary yet; draft and review it first.` }, { status: 409 });
  }
  if (summary.draft > 0) {
    return NextResponse.json({ error: `${locale} still has ${summary.draft} draft term(s); approve or edit them first.` }, { status: 409 });
  }
  return null;
}

async function spendCheck(locale: string, allowLowBalance: boolean): Promise<{ view: QueueSpendCheckView; slugs: string[]; jobs: Partial<Record<TranslationRecordKind, number>> }> {
  const reads = getPublicDataReadAdapter();
  const [context, scope] = await Promise.all([loadTranslationContext(locale), publicJobSlugs(reads, TRANSLATION_RECORD_KINDS)]);
  const check = await checkQueueSpend({
    reads,
    context,
    kinds: TRANSLATION_RECORD_KINDS,
    slugs: scope.slugs,
    lockedPages: "skip",
    model: TRANSLATION_MODEL,
    apiKey: process.env.OPENROUTER_API_KEY,
    allowLowBalance,
  });
  return { view: queueSpendCheckView(TRANSLATION_MODEL, check), ...scope };
}

export const GET = protectedRouteOperation({
  auth: "admin",
  rateLimit: "editorHeavyWrite",
  unexpectedErrorLabel: "Failed to estimate the main translation via Next route:",
  unexpectedErrorMessage: "Unable to estimate the main translation right now.",
  operation: async ({ request, auth }) => {
    getDataBackend();
    let locale: string;
    try {
      locale = parseLocale(new URL(request.url).searchParams.get("locale"));
    } catch (error) {
      if (error instanceof JsonBodyError) return NextResponse.json({ error: error.message }, { status: error.status });
      throw error;
    }
    const denied = glossaryLocaleAccess(auth, locale);
    if (denied) return denied;
    const notReady = await glossaryNotReady(locale);
    if (notReady) return notReady;
    const response: MainRunSpendResponse = { ok: true, locale, check: (await spendCheck(locale, false)).view };
    return NextResponse.json(response);
  },
});

export const POST = protectedRouteOperation<EnqueueAllBody, ParsedEnqueueAll>({
  auth: "admin",
  rateLimit: "editorHeavyWrite",
  body: {
    maxBytes: GLOSSARY_BODY_MAX_BYTES,
    parse: (raw) => ({ locale: parseLocale(raw.locale), allowLowBalance: raw.allowLowBalance === true }),
  },
  unexpectedErrorLabel: "Failed to enqueue the main translation via Next route:",
  unexpectedErrorMessage: "Unable to enqueue the main translation right now.",
  operation: async ({ body, auth }) => {
    const requestedThrough = Date.now();
    getDataBackend();
    const denied = glossaryLocaleAccess(auth, body.locale);
    if (denied) return denied;
    const notReady = await glossaryNotReady(body.locale);
    if (notReady) return notReady;

    const { view: check, slugs, jobs } = await spendCheck(body.locale, body.allowLowBalance);
    if (!check.allowed) {
      return NextResponse.json(
        { error: `Not queued: ${check.reason}. Add credits, or tick the override to queue anyway.`, code: "TRANSLATION_BALANCE_LOW", check },
        { status: 409 },
      );
    }

    const runId = randomUUID();
    await enqueueTranslationJobs([body.locale], slugs, { run: { id: runId, mode: "bulk" } });
    await markRetranslationRequested(body.locale, undefined, requestedThrough);
    if (check.overridden) console.warn("[translation-glossary] main run queued with the balance override", { locale: body.locale, reason: check.reason });
    return NextResponse.json({ ok: true, locale: body.locale, runId, status: "queued", requestedAt: requestedThrough, jobs, total: slugs.length, overridden: check.overridden });
  },
});
