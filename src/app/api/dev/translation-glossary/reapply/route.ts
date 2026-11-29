import { NextResponse } from "next/server";

import { JsonBodyError } from "@/lib/http/readJsonBody";
import { protectedRouteOperation } from "@/lib/http/protectedRouteOperation";
import { getPublicDataReadAdapter } from "@server/data/publicData.reads";
import { getDataBackend } from "@server/postgres/runtime/backend";
import { TRANSLATION_RECORD_KINDS, type TranslationRecordKind } from "@server/translation/liveTranslation";
import { applyReapply, planReapply, ReapplyRecordMissingError, type ReapplyScope } from "@server/translation/reapply";
import type { ReapplyResponse } from "@/lib/glossary/glossaryApiTypes";
import { GLOSSARY_BODY_MAX_BYTES, glossaryLocaleAccess, parseLocale } from "../glossaryRoutes";

export const runtime = "nodejs";
export const maxDuration = 300;

const MAX_SLUG_LENGTH = 200;

type ReapplyBody = { locale?: unknown; scope?: unknown; includeLocked?: unknown };
type ParsedReapply = { locale: string; scope: ReapplyScope; includeLocked: boolean };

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

export const POST = protectedRouteOperation<ReapplyBody, ParsedReapply>({
  auth: "admin",
  rateLimit: "editorHeavyWrite",
  body: { maxBytes: GLOSSARY_BODY_MAX_BYTES, parse: (raw) => {
    if (raw.includeLocked !== undefined && typeof raw.includeLocked !== "boolean") throw new JsonBodyError(400, "includeLocked must be true or false.");
    return { locale: parseLocale(raw.locale), scope: parseScope(raw.scope), includeLocked: raw.includeLocked === true };
  } },
  mapError: (error) => (error instanceof ReapplyRecordMissingError ? NextResponse.json({ error: error.message }, { status: 404 }) : null),
  unexpectedErrorLabel: "Failed to re-apply translations via Next route:",
  unexpectedErrorMessage: "Unable to re-apply the translation right now.",
  operation: async ({ body, auth }) => {
    getDataBackend();
    const denied = glossaryLocaleAccess(auth, body.locale);
    if (denied) return denied;
    const outcome = await applyReapply(body.locale, await planReapply(getPublicDataReadAdapter(), body.locale, body.scope, { includeLocked: body.includeLocked }));
    const response: ReapplyResponse = { ok: true, status: "queued", locale: body.locale, scope: body.scope, includeLocked: body.includeLocked, ...outcome };
    return NextResponse.json(response);
  },
});
