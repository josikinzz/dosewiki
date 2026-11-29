import { NextResponse } from "next/server";
import { protectedRouteOperation } from "@/lib/http/protectedRouteOperation";
import { JsonBodyError } from "@/lib/http/readJsonBody";
import { proofreadingLocales } from "@/lib/auth/roles";
import { getPublicDataReadAdapter } from "@server/data/publicData.reads";
import { getDataBackend } from "@server/postgres/runtime/backend";
import { publishPublicCache } from "@server/next/publishPublicCache";
import type { TranslationRecordKind } from "@server/translation/liveTranslation";
import { readReviewRows } from "@server/translation/narrativeReview";
import type { ReviewReason } from "@server/translation/reviewReason";
import { markApprovalChangeSeen } from "@server/translation/approvalChanges";
import { parseDeclineReason } from "@server/translation/suggestionRules";
import {
  acceptSuggestion,
  countPendingSuggestions,
  createSuggestion,
  declineSuggestion,
  readMySuggestions,
  readPendingSuggestionIds,
  readSuggestionQueue,
  withdrawSuggestion,
} from "@server/translation/suggestionStore";
import { parseLocale } from "../translation-glossary/glossaryRoutes";
import { parseReasonFields } from "../translation-workbench/workbenchRoutes";
import { parseReviewLocation, reviewPublicationTargets } from "../translation-narrative/narrativeRoutes";
import { grantOf, openAccess, proofreadAccess, suggestionError, translatorAccess } from "./suggestionRoutes";

export const runtime = "nodejs";
export const maxDuration = 300;

type Location = { locale: string; kind: TranslationRecordKind; slug: string };

type SuggestionAction =
  | ({ action: "create"; id: string; sourceVersion: string; proposal: string; note: unknown } & Location)
  | { action: "withdraw"; locale: string; id: number }
  | { action: "accept"; locale: string; id: number; target?: string; confirmedVersion?: string; reason: ReviewReason; glossaryExceptions: string[] }
  | { action: "decline"; locale: string; id: number; reason: string }
  | { action: "approval-change-seen"; locale: string; id: number };

function digest(raw: unknown, label: string): string {
  if (typeof raw !== "string" || !/^\w{64}$/.test(raw)) throw new JsonBodyError(400, `Reload ${label} first.`);
  return raw;
}

function rowId(raw: unknown): number {
  if (!Number.isSafeInteger(raw) || Number(raw) < 1) throw new JsonBodyError(400, "Choose a suggestion.");
  return Number(raw);
}

function parseAction(raw: Record<string, unknown>): SuggestionAction {
  switch (raw?.action) {
    case "create": {
      if (typeof raw.proposal !== "string" || raw.proposal.length > 60_000) throw new JsonBodyError(400, "Enter your suggested wording.");
      return { action: "create", ...parseReviewLocation(raw), id: digest(raw.id, "the paragraph"), sourceVersion: digest(raw.sourceVersion, "the page"), proposal: raw.proposal, note: raw.note };
    }
    case "withdraw":
      return { action: "withdraw", locale: parseLocale(raw.locale), id: rowId(raw.id) };
    case "accept": {
      const { reason, glossaryExceptions } = parseReasonFields({ ...raw, reason: raw.reason ?? "Accepted a proofreading suggestion" });
      if (raw.target !== undefined && (typeof raw.target !== "string" || !raw.target.trim() || raw.target.length > 30000)) throw new JsonBodyError(400, "Enter the wording to approve, up to 30000 characters.");
      return {
        action: "accept", locale: parseLocale(raw.locale), id: rowId(raw.id), reason, glossaryExceptions,
        ...(typeof raw.target === "string" ? { target: raw.target } : {}),
        ...(raw.confirmedVersion === undefined ? {} : { confirmedVersion: digest(raw.confirmedVersion, "the paragraph") }),
      };
    }
    case "decline":
      try {
        return { action: "decline", locale: parseLocale(raw.locale), id: rowId(raw.id), reason: parseDeclineReason(raw.reason) };
      } catch (error) {
        if (error instanceof JsonBodyError) throw error;
        throw new JsonBodyError(400, error instanceof Error ? error.message : "Give a short reason.");
      }
    case "approval-change-seen":
      return { action: "approval-change-seen", locale: parseLocale(raw.locale), id: rowId(raw.id) };
    default:
      throw new JsonBodyError(400, "Choose create, withdraw, accept, decline or approval-change-seen.");
  }
}

const NO_STORE = { "Cache-Control": "private, no-store" };

export const GET = protectedRouteOperation({
  auth: "proofreader",
  rateLimit: "editorPolledRead",
  mapError: suggestionError,
  unexpectedErrorLabel: "Translation suggestions read failed",
  unexpectedErrorMessage: "Unable to read proofreading suggestions right now.",
  operation: async ({ request, auth, actorEmail }) => {
    const params = new URL(request.url).searchParams;
    const view = params.get("view") ?? "mine";
    getDataBackend();
    if (view === "mine") {
      const locale = params.get("locale");
      const suggestions = await readMySuggestions(actorEmail, locale ? parseLocale(locale) : undefined);
      return NextResponse.json({ ok: true, locales: proofreadingLocales(grantOf(auth)), proofreads: grantOf(auth).proofreadLocales ?? [], suggestions }, { headers: NO_STORE });
    }
    const locale = parseLocale(params.get("locale"));
    if (view === "queue" || view === "count") {
      const denied = translatorAccess(auth, locale);
      if (denied) return denied;
      if (view === "count") return NextResponse.json({ ok: true, locale, pending: await countPendingSuggestions(locale) }, { headers: NO_STORE });
      const offset = Number(params.get("offset") ?? 0);
      if (!Number.isSafeInteger(offset) || offset < 0) throw new JsonBodyError(400, "Choose a valid offset.");
      return NextResponse.json({ ok: true, locale, offset, ...(await readSuggestionQueue(getPublicDataReadAdapter(), locale, offset)) }, { headers: NO_STORE });
    }
    if (view === "page") {
      const location = parseReviewLocation(Object.fromEntries(params));
      const denied = openAccess(auth, location.locale);
      if (denied) return denied;
      const page = await readReviewRows(getPublicDataReadAdapter(), location.locale, location.kind, location.slug);
      const mine = await readPendingSuggestionIds(actorEmail, location.locale, location.kind, page.slug);
      return NextResponse.json({ ok: true, locale: location.locale, kind: location.kind, ...page, mine }, { headers: NO_STORE });
    }
    throw new JsonBodyError(400, "Choose view mine, page, queue or count.");
  },
});

export const POST = protectedRouteOperation({
  auth: "proofreader",
  rateLimit: "editorSmallWrite",
  body: { maxBytes: 160 * 1024, parse: parseAction },
  mapError: suggestionError,
  unexpectedErrorLabel: "Translation suggestion write failed",
  unexpectedErrorMessage: "Unable to save that suggestion right now.",
  operation: async ({ body, auth, actorEmail }) => {
    getDataBackend();
    switch (body.action) {
      case "create": {
        const denied = proofreadAccess(auth, body.locale);
        if (denied) return denied;
        const suggestion = await createSuggestion(getPublicDataReadAdapter(), {
          locale: body.locale, kind: body.kind, slug: body.slug, id: body.id, sourceVersion: body.sourceVersion, proposal: body.proposal, note: body.note, proposer: actorEmail,
        });
        return NextResponse.json({ ok: true, suggestion });
      }
      case "withdraw":
        return NextResponse.json({ ok: true, suggestion: await withdrawSuggestion({ id: body.id, locale: body.locale, proposer: actorEmail }) });
      case "accept": {
        const denied = translatorAccess(auth, body.locale);
        if (denied) return denied;
        const accepted = await acceptSuggestion(getPublicDataReadAdapter(), {
          id: body.id, locale: body.locale, actor: actorEmail, target: body.target, confirmedVersion: body.confirmedVersion, reason: body.reason, glossaryExceptions: body.glossaryExceptions,
        }, { publications: (kind, slug) => reviewPublicationTargets(kind, slug, body.locale) });
        const targets = reviewPublicationTargets(accepted.kind, accepted.slug, body.locale);
        const publication = targets.length ? await publishPublicCache({ targets, source: "manual" }) : [];
        return NextResponse.json({ ok: true, suggestion: accepted.suggestion, entry: accepted.entry, publication });
      }
      case "decline": {
        const denied = translatorAccess(auth, body.locale);
        if (denied) return denied;
        return NextResponse.json({ ok: true, suggestion: await declineSuggestion({ id: body.id, locale: body.locale, actor: actorEmail, reason: body.reason }) });
      }
      case "approval-change-seen": {
        const denied = translatorAccess(auth, body.locale);
        if (denied) return denied;
        if (!(await markApprovalChangeSeen({ id: body.id, locale: body.locale, viewer: actorEmail }))) throw new JsonBodyError(404, "That note is already closed or is not yours.");
        return NextResponse.json({ ok: true });
      }
    }
  },
});
