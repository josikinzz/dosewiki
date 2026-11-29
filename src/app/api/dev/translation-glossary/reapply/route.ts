import { NextResponse } from "next/server";

import { JsonBodyError } from "@/lib/http/readJsonBody";
import { protectedRouteOperation } from "@/lib/http/protectedRouteOperation";
import { getPublicDataReadAdapter } from "@server/data/publicData.reads";
import { getDataBackend } from "@server/postgres/runtime/backend";
import { loadTranslationContext, TRANSLATION_MODEL, TRANSLATION_RECORD_KINDS, type TranslationRecordKind } from "@server/translation/liveTranslation";
import { applyReapply, planReapply, ReapplyRecordMissingError, type ReapplyScope } from "@server/translation/reapply";
import { reapplyEstimateSlugs } from "@server/translation/segmentDemand";
import { checkQueueSpend, checkSpend, queueSpendCheckView } from "@server/translation/translationSpend";
import type { MainRunSpendResponse, ReapplyResponse } from "@/lib/glossary/glossaryApiTypes";
import { GLOSSARY_BODY_MAX_BYTES, glossaryLocaleAccess, parseLocale } from "../glossaryRoutes";

export const runtime = "nodejs";
export const maxDuration = 300;

const MAX_SLUG_LENGTH = 200;

type ReapplyBody = { locale?: unknown; scope?: unknown; includeLocked?: unknown; allowLowBalance?: unknown };
type ParsedReapply = { locale: string; scope: ReapplyScope; includeLocked: boolean; allowLowBalance: boolean };

function parseRecordKind(raw: unknown): TranslationRecordKind {
  if (typeof raw === "string" && (TRANSLATION_RECORD_KINDS as readonly string[]).includes(raw)) return raw as TranslationRecordKind;
  throw new JsonBodyError(400, `Choose a kind of page: ${TRANSLATION_RECORD_KINDS.join(", ")}.`);
}

function parseScope(raw: unknown): ReapplyScope {
  const scope = raw && typeof raw === "object" ? raw as Record<string, unknown> : {};
  if (scope.kind === "all") return { kind: "all" };
  if (scope.kind === "kind") return { kind: "kind", recordKind: parseRecordKind(scope.recordKind) };
  if (scope.kind === "record") {
    const slug = typeof scope.slug === "string" ? scope.slug.trim() : "";
    if (!slug || slug.length > MAX_SLUG_LENGTH) throw new JsonBodyError(400, "Name the page by its slug.");
    return { kind: "record", recordKind: parseRecordKind(scope.recordKind), slug };
  }
  throw new JsonBodyError(400, "Choose one page, one kind of page, or everything.");
}

const reapplyKinds = (scope: ReapplyScope): readonly TranslationRecordKind[] => (scope.kind === "all" ? TRANSLATION_RECORD_KINDS : [scope.recordKind]);

function parseQueryScope(params: URLSearchParams): ReapplyScope {
  const kind = params.get("scope");
  if (kind === "all") return { kind: "all" };
  return parseScope({ kind, recordKind: params.get("recordKind"), slug: params.get("slug") ?? undefined });
}

export const GET = protectedRouteOperation({
  auth: "admin",
  rateLimit: "editorHeavyWrite",
  mapError: (error) => (error instanceof ReapplyRecordMissingError ? NextResponse.json({ error: error.message }, { status: 404 }) : null),
  unexpectedErrorLabel: "Failed to estimate a re-apply via Next route:",
  unexpectedErrorMessage: "Unable to estimate the re-apply right now.",
  operation: async ({ request, auth }) => {
    getDataBackend();
    let locale: string;
    let scope: ReapplyScope;
    let includeLocked: boolean;
    try {
      const params = new URL(request.url).searchParams;
      locale = parseLocale(params.get("locale"));
      scope = parseQueryScope(params);
      const raw = params.get("includeLocked");
      if (raw !== null && raw !== "true" && raw !== "false") throw new JsonBodyError(400, "includeLocked must be true or false.");
      includeLocked = raw === "true";
    } catch (error) {
      if (error instanceof JsonBodyError) return NextResponse.json({ error: error.message }, { status: error.status });
      throw error;
    }
    const denied = glossaryLocaleAccess(auth, locale);
    if (denied) return denied;
    const reads = getPublicDataReadAdapter();
    const context = await loadTranslationContext(locale);
    const { slugs, outdated } = await reapplyEstimateSlugs(reads, locale, scope);
    const check = await checkQueueSpend({
      reads, context, kinds: reapplyKinds(scope), slugs, outdated, lockedPages: includeLocked ? "include" : "skip", forced: true,
      model: TRANSLATION_MODEL, apiKey: process.env.OPENROUTER_API_KEY, allowLowBalance: false,
    });
    const response: MainRunSpendResponse = { ok: true, locale, check: queueSpendCheckView(TRANSLATION_MODEL, check) };
    return NextResponse.json(response);
  },
});

export const POST = protectedRouteOperation<ReapplyBody, ParsedReapply>({
  auth: "admin",
  rateLimit: "editorHeavyWrite",
  body: { maxBytes: GLOSSARY_BODY_MAX_BYTES, parse: (raw) => {
    if (raw.includeLocked !== undefined && typeof raw.includeLocked !== "boolean") throw new JsonBodyError(400, "includeLocked must be true or false.");
    if (raw.allowLowBalance !== undefined && typeof raw.allowLowBalance !== "boolean") throw new JsonBodyError(400, "allowLowBalance must be true or false.");
    return { locale: parseLocale(raw.locale), scope: parseScope(raw.scope), includeLocked: raw.includeLocked === true, allowLowBalance: raw.allowLowBalance === true };
  } },
  mapError: (error) => (error instanceof ReapplyRecordMissingError ? NextResponse.json({ error: error.message }, { status: 404 }) : null),
  unexpectedErrorLabel: "Failed to re-apply translations via Next route:",
  unexpectedErrorMessage: "Unable to re-apply the translation right now.",
  operation: async ({ body, auth }) => {
    getDataBackend();
    const denied = glossaryLocaleAccess(auth, body.locale);
    if (denied) return denied;
    const plan = await planReapply(getPublicDataReadAdapter(), body.locale, body.scope, { includeLocked: body.includeLocked });
    const unique = new Set(plan.hashes).size;
    const check = queueSpendCheckView(TRANSLATION_MODEL, await checkSpend({
      model: TRANSLATION_MODEL, demand: { machine: unique, due: unique, countedFrom: "re-apply plan" },
      apiKey: process.env.OPENROUTER_API_KEY, allowLowBalance: body.allowLowBalance,
    }));
    if (!check.allowed) {
      return NextResponse.json(
        { error: `Not re-applied: ${check.reason}. Add credits, or tick the override to re-apply anyway.`, code: "TRANSLATION_BALANCE_LOW", check },
        { status: 409 },
      );
    }
    const outcome = await applyReapply(body.locale, plan);
    if (check.overridden) console.warn("[translation-glossary] re-apply queued with the balance override", { locale: body.locale, reason: check.reason });
    const response: ReapplyResponse = { ok: true, status: "queued", locale: body.locale, scope: body.scope, includeLocked: body.includeLocked, ...outcome, overridden: check.overridden };
    return NextResponse.json(response);
  },
});
