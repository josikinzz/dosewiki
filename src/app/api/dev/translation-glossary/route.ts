import { NextResponse } from "next/server";

import { JsonBodyError } from "@/lib/http/readJsonBody";
import { protectedRouteOperation } from "@/lib/http/protectedRouteOperation";
import { LIVE_LOCALE_CODES } from "@server/next/localeHostPolicy";
import { getDataBackend } from "@server/postgres/runtime/backend";
import {
  glossaryLocales,
  pendingRetranslation,
  readGlossaryRows,
} from "@server/translation/glossary";
import { readGlossaryReviewRows } from "@server/translation/glossaryReview";
import { loadGlosses } from "@server/translation/glossaryGloss";
import { loadApprovedStyleGuide } from "@server/translation/approvedStyleGuide";
import { TRANSLATION_MODEL, translationContextFromRows, type TranslationContext } from "@server/translation/liveTranslation";
import { readTranslationSpendView } from "@server/translation/translationSpend";
import { roleMeetsFloor } from "@/lib/auth/roles";
import { translationJobCounts, translationSegmentTotal } from "@server/translation/segmentStore";
import { readSegmentCurrencyWithin } from "@server/translation/segmentCurrency";
import { getGlossaryUsages } from "@server/translation/glossaryUsage";
import { loadGlossaryFamilies } from "@server/translation/glossaryFamilies";
import { getPublicEffectIndex } from "@server/data/publicData";
import {
  glossaryAccessibleLocales,
  glossaryLocaleAccess,
  parseLocale,
  parsePromptVersion,
} from "./glossaryRoutes";
import type { GlossaryListResponse, GlossaryLocaleOption, GlossaryProgressResponse } from "@/lib/glossary/glossaryApiTypes";

export const runtime = "nodejs";

const LIST_CURRENCY_BUDGET_MS = 1500;

async function segmentsWithin(context: TranslationContext): Promise<{ total: number; current: number | null }> {
  const currency = await readSegmentCurrencyWithin(context, LIST_CURRENCY_BUDGET_MS);
  return currency ? { total: currency.total, current: currency.current } : { total: await translationSegmentTotal(context.locale.code), current: null };
}

async function localeContext(locale: string, rows?: Awaited<ReturnType<typeof readGlossaryRows>>): Promise<TranslationContext> {
  const [glossaryRows, glosses, styleGuide] = await Promise.all([rows ?? readGlossaryRows(locale, { status: "approved" }), loadGlosses(), loadApprovedStyleGuide(locale)]);
  return translationContextFromRows(locale, glossaryRows, glosses, styleGuide);
}

export const GET = protectedRouteOperation({
  auth: "translator",
  rateLimit: "editorPolledRead",
  unexpectedErrorLabel:
    "Failed to load the translation glossary via Next route:",
  unexpectedErrorMessage: "Unable to load the translation glossary right now.",
  operation: async ({ request, auth }) => {
    getDataBackend();

    const searchParams = new URL(request.url).searchParams;
    const requested = searchParams.get("locale");
    const includeUsage = searchParams.get("includeUsage") === "1";
    const allowedLocales = glossaryAccessibleLocales(auth);
    if (allowedLocales.length === 0)
      return NextResponse.json(
        {
          error:
            "No glossary languages are approved for your account. Ask an admin to assign a language.",
        },
        { status: 403 },
      );
    let locale: string;
    let progressVersion: string | null = null;
    try {
      locale = parseLocale(requested ?? allowedLocales[0]);
      if (searchParams.get("progress") === "1")
        progressVersion = parsePromptVersion(searchParams.get("promptVersion"));
    } catch (error) {
      if (error instanceof JsonBodyError)
        return NextResponse.json(
          { error: error.message },
          { status: error.status },
        );
      throw error;
    }
    const denied = glossaryLocaleAccess(auth, locale);
    if (denied) return denied;

    const spendFor = (runId: string | null) =>
      roleMeetsFloor(auth.role, "admin") ? readTranslationSpendView(TRANSLATION_MODEL, runId) : Promise.resolve(undefined);
    if (progressVersion !== null) {
      const context = await localeContext(locale);
      const [segments, jobs] = await Promise.all([
        segmentsWithin(context),
        translationJobCounts(locale),
      ]);
      const spend = await spendFor(jobs.runId);
      const progress: GlossaryProgressResponse = {
        ok: true,
        generatedAt: Date.now(),
        locale,
        promptVersion: context.promptVersion,
        segments,
        jobs,
        ...(spend ? { spend } : {}),
      };
      return NextResponse.json(progress);
    }

    const [summaries, rows] = await Promise.all([
      glossaryLocales(allowedLocales),
      readGlossaryRows(locale),
    ]);
    const context = await localeContext(locale, rows);
    const [segments, jobs, reviewRows, families] = await Promise.all([
      segmentsWithin(context),
      translationJobCounts(locale),
      readGlossaryReviewRows(locale, rows),
      loadGlossaryFamilies({ getPublicEffectIndex }, rows),
    ]);
    const spend = await spendFor(jobs.runId);
    const liveCodes: readonly string[] = LIVE_LOCALE_CODES;
    const byLocale: Record<string, GlossaryLocaleOption> = {};
    for (const code of allowedLocales)
      byLocale[code] = {
        locale: code,
        draft: 0,
        approved: 0,
        live: liveCodes.includes(code),
      };
    for (const summary of summaries)
      if (allowedLocales.includes(summary.locale))
        byLocale[summary.locale] = {
          ...summary,
          live: liveCodes.includes(summary.locale),
        };

    const body: GlossaryListResponse = {
      ok: true,
      generatedAt: Date.now(),
      locale,
      promptVersion: context.promptVersion,
      segments,
      jobs,
      ...(spend ? { spend } : {}),
      locales: Object.values(byLocale).sort((a, b) => a.locale.localeCompare(b.locale)),
      rows: reviewRows,
      usages: includeUsage ? await getGlossaryUsages(reviewRows.map((row) => ({ term: row.term, kind: row.kind }))) : undefined,
      pending: pendingRetranslation(rows),
      glosses: context.glosses,
      families,
    };
    return NextResponse.json(body);
  },
});
