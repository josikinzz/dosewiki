import { NextResponse } from "next/server";
import { protectedRouteOperation } from "@/lib/http/protectedRouteOperation";
import { JsonBodyError } from "@/lib/http/readJsonBody";
import { getPublicDataReadAdapter } from "@server/data/publicData.reads";
import { getDataBackend } from "@server/postgres/runtime/backend";
import {
  applyFindings,
  cancelCheckRun,
  dismissFindings,
  estimateModelCheck,
  loadCheckRules,
  planApply,
  planModelCheck,
  queueCheckRun,
  readCheckFindings,
  readCheckRuns,
  type FindingSelection,
} from "@server/translation/consistencyChecks";
import {
  CHECK_DISMISS_MAX,
  CHECK_FINDINGS_PAGE_SIZE,
  CHECK_SELECTION_MAX,
  type CheckFindingsResponse,
  type CheckRunsResponse,
  type CheckScope,
} from "@server/translation/consistencyCheckTypes";
import { TRANSLATION_RECORD_KINDS, type TranslationRecordKind } from "@server/translation/liveTranslation";
import { TranslationReviewError } from "@server/translation/reviewStore";
import { checkBalanceForEstimate } from "@server/translation/translationSpend";
import { glossaryLocaleAccess, parseLocale } from "../translation-glossary/glossaryRoutes";
import { workbenchError } from "../translation-workbench/workbenchRoutes";

export const runtime = "nodejs";
export const maxDuration = 300;

const KEY = /^[a-f0-9]{40}$/;
const RULE_ID = /^[a-z0-9][a-z0-9-]{0,59}$/;
const DIGEST = /^[a-f0-9]{16}$/;

function parseRecordKind(raw: unknown): TranslationRecordKind {
  if (typeof raw === "string" && (TRANSLATION_RECORD_KINDS as readonly string[]).includes(raw)) return raw as TranslationRecordKind;
  throw new JsonBodyError(400, `Choose a kind of page: ${TRANSLATION_RECORD_KINDS.join(", ")}.`);
}

function parseScope(raw: unknown): CheckScope {
  const scope = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  if (scope.kind === "all") return { kind: "all" };
  if (scope.kind === "kind") return { kind: "kind", recordKind: parseRecordKind(scope.recordKind) };
  if (scope.kind === "record") {
    const slug = typeof scope.slug === "string" ? scope.slug.trim() : "";
    if (!slug || slug.length > 200) throw new JsonBodyError(400, "Name the page by its slug.");
    return { kind: "record", recordKind: parseRecordKind(scope.recordKind), slug };
  }
  throw new JsonBodyError(400, "Choose one page, one kind of page, or the whole language.");
}

function parseKeys(raw: unknown, max: number): string[] {
  if (!Array.isArray(raw) || raw.length === 0 || raw.length > max || raw.some((key) => typeof key !== "string" || !KEY.test(key)))
    throw new JsonBodyError(400, `Choose between 1 and ${max} findings.`);
  return [...new Set(raw as string[])];
}

function parseSelection(raw: Record<string, unknown>): FindingSelection {
  if (raw.ruleId !== undefined) {
    if (typeof raw.ruleId !== "string" || !RULE_ID.test(raw.ruleId)) throw new JsonBodyError(400, "Choose a check by its id.");
    return { ruleId: raw.ruleId };
  }
  return { keys: parseKeys(raw.keys, CHECK_SELECTION_MAX) };
}

function parseDigest(raw: unknown, what: string): string {
  if (typeof raw !== "string" || !DIGEST.test(raw)) throw new JsonBodyError(400, `Review the ${what} before starting.`);
  return raw;
}

type ChecksRequest =
  | { locale: string; action: "start-mechanical"; scope: CheckScope }
  | { locale: string; action: "estimate-model"; scope: CheckScope }
  | { locale: string; action: "start-model"; scope: CheckScope; confirm: string; allowLowBalance: boolean }
  | { locale: string; action: "cancel"; runId: string }
  | { locale: string; action: "dismiss"; keys: string[]; note: string }
  | { locale: string; action: "estimate-apply"; selection: FindingSelection }
  | { locale: string; action: "apply"; selection: FindingSelection; confirm: string };

function parse(raw: Record<string, unknown>): ChecksRequest {
  if (!raw || typeof raw !== "object") throw new JsonBodyError(400, "Choose an action.");
  const locale = parseLocale(raw.locale);
  switch (raw.action) {
    case "start-mechanical":
    case "estimate-model":
      return { locale, action: raw.action, scope: parseScope(raw.scope) };
    case "start-model":
      if (raw.allowLowBalance !== undefined && typeof raw.allowLowBalance !== "boolean") throw new JsonBodyError(400, "allowLowBalance must be true or false.");
      return { locale, action: "start-model", scope: parseScope(raw.scope), confirm: parseDigest(raw.confirm, "estimate"), allowLowBalance: raw.allowLowBalance === true };
    case "cancel":
      if (typeof raw.runId !== "string" || !/^[0-9a-f-]{36}$/.test(raw.runId)) throw new JsonBodyError(400, "Choose a check run to cancel.");
      return { locale, action: "cancel", runId: raw.runId };
    case "dismiss": {
      if (raw.note !== undefined && (typeof raw.note !== "string" || raw.note.length > 500)) throw new JsonBodyError(400, "Keep the note under 500 characters.");
      return { locale, action: "dismiss", keys: parseKeys(raw.keys, CHECK_DISMISS_MAX), note: typeof raw.note === "string" && raw.note.trim() ? raw.note.trim() : "Fine as written" };
    }
    case "estimate-apply":
      return { locale, action: "estimate-apply", selection: parseSelection(raw) };
    case "apply":
      return { locale, action: "apply", selection: parseSelection(raw), confirm: parseDigest(raw.confirm, "count") };
    default:
      throw new JsonBodyError(400, "Choose a known action.");
  }
}

export const GET = protectedRouteOperation({
  auth: "translator",
  rateLimit: "editorPolledRead",
  mapError: workbenchError,
  unexpectedErrorLabel: "Consistency check read failed",
  unexpectedErrorMessage: "Unable to read the consistency checks right now.",
  operation: async ({ request, auth }) => {
    const params = new URL(request.url).searchParams;
    const locale = parseLocale(params.get("locale"));
    const denied = glossaryLocaleAccess(auth, locale);
    if (denied) return denied;
    getDataBackend();
    const headers = { "Cache-Control": "private, no-store" };
    const ruleId = params.get("rule");
    if (ruleId !== null) {
      if (!RULE_ID.test(ruleId)) throw new JsonBodyError(400, "Choose a check by its id.");
      const offset = Number(params.get("offset") ?? 0);
      if (!Number.isSafeInteger(offset) || offset < 0 || offset % CHECK_FINDINGS_PAGE_SIZE !== 0) throw new JsonBodyError(400, `Choose an offset that is a multiple of ${CHECK_FINDINGS_PAGE_SIZE}.`);
      const page = await readCheckFindings(locale, ruleId, offset);
      const body: CheckFindingsResponse = { ok: true, locale, ruleId, ...page };
      return NextResponse.json(body, { headers });
    }
    const [runs, rules] = [await readCheckRuns(locale), await loadCheckRules(locale)];
    const body: CheckRunsResponse = { ok: true, locale, runs, rules: rules.rules.length };
    return NextResponse.json(body, { headers });
  },
});

export const POST = protectedRouteOperation<Record<string, unknown>, ChecksRequest>({
  auth: "translator",
  rateLimit: "editorSmallWrite",
  body: { maxBytes: 128 * 1024, parse },
  mapError: workbenchError,
  unexpectedErrorLabel: "Consistency check action failed",
  unexpectedErrorMessage: "Unable to do that right now.",
  operation: async ({ body, auth, actorEmail }) => {
    const denied = glossaryLocaleAccess(auth, body.locale);
    if (denied) return denied;
    getDataBackend();
    const reads = getPublicDataReadAdapter();
    switch (body.action) {
      case "start-mechanical": {
        const run = await queueCheckRun({ locale: body.locale, check: "mechanical", scope: body.scope, trigger: "manual", actor: actorEmail });
        return NextResponse.json({ ok: true, run });
      }
      case "estimate-model":
        return NextResponse.json({ ok: true, estimate: await estimateModelCheck(reads, body.locale, body.scope) });
      case "start-model": {
        const plan = await planModelCheck(reads, body.locale, body.scope);
        const { pageList: _pageList, cursor: _cursor, ...estimate } = plan;
        if (plan.digest !== body.confirm)
          return NextResponse.json({ error: "The paragraph count changed since the estimate. Review the new estimate before starting.", code: "CHECK_ESTIMATE_CHANGED", estimate }, { status: 409 });
        if (plan.paragraphs === 0) throw new TranslationReviewError("Nothing in this scope has machine wording to check.", 409, "CHECK_NOTHING_TO_CHECK");
        const canOverride = auth.role === "admin";
        if (body.allowLowBalance && !canOverride) return NextResponse.json({ error: "Only an admin can start a model check past the balance check." }, { status: 403 });
        const balance = await checkBalanceForEstimate({ estimateUsd: plan.usd, apiKey: process.env.OPENROUTER_API_KEY, allowLowBalance: body.allowLowBalance });
        if (!balance.allowed) {
          const next = canOverride ? "Add credits, or tick the override to start anyway." : "Add credits, or ask an admin to start it.";
          return NextResponse.json({ error: `Not started: ${balance.reason}. ${next}`, code: "TRANSLATION_BALANCE_LOW", estimate, balance, canOverride }, { status: 409 });
        }
        const run = await queueCheckRun({ locale: body.locale, check: "model", scope: body.scope, trigger: "manual", actor: actorEmail, model: plan });
        if (balance.overridden) console.warn("[translation-checks] model check started with the balance override", { locale: body.locale, reason: balance.reason });
        return NextResponse.json({ ok: true, run, overridden: balance.overridden });
      }
      case "cancel":
        return NextResponse.json({ ok: true, run: await cancelCheckRun(body.locale, body.runId, actorEmail) });
      case "dismiss":
        return NextResponse.json({ ok: true, dismissed: await dismissFindings(body.locale, body.keys, actorEmail, body.note) });
      case "estimate-apply": {
        const { hashes: _hashes, records: _records, ...plan } = await planApply(reads, body.locale, body.selection);
        return NextResponse.json({ ok: true, plan });
      }
      case "apply":
        return NextResponse.json({ ok: true, outcome: await applyFindings(reads, body.locale, body.selection, body.confirm, actorEmail) });
    }
  },
});
