import { NextResponse } from "next/server";
import { protectedRouteOperation } from "@/lib/http/protectedRouteOperation";
import { JsonBodyError } from "@/lib/http/readJsonBody";
import { getPublicDataReadAdapter } from "@server/data/publicData.reads";
import { getDataBackend } from "@server/postgres/runtime/backend";
import { publishPublicCache } from "@server/next/publishPublicCache";
import { approveAndLockPage, unlockPage } from "@server/translation/narrativeReview";
import type { TranslationRecordKind } from "@server/translation/liveTranslation";
import type { ReviewReason } from "@server/translation/reviewReason";
import { glossaryLocaleAccess } from "../translation-glossary/glossaryRoutes";
import { parseReasonFields, workbenchError } from "../translation-workbench/workbenchRoutes";
import { parseReviewLocation, reviewPublicationTargets } from "../translation-narrative/narrativeRoutes";
import { labelLock, viewerOf } from "@server/translation/actorLabels";

export const runtime = "nodejs";
export const maxDuration = 300;

type PageAction =
  | { action: "approve-lock"; locale: string; kind: TranslationRecordKind; slug: string; sourceVersion: string; pageVersion: string; expectedPageRevision: number; reason: ReviewReason }
  | { action: "unlock"; locale: string; kind: TranslationRecordKind; slug: string; expectedPageRevision: number; reason: ReviewReason };

function digest(raw: unknown, label: string): string {
  if (typeof raw !== "string" || !/^\w{64}$/.test(raw)) throw new JsonBodyError(400, `Reload the page before ${label}.`);
  return raw;
}

function parsePageAction(raw: Record<string, unknown>): PageAction {
  const location = parseReviewLocation(raw);
  if (!Number.isSafeInteger(raw.expectedPageRevision) || Number(raw.expectedPageRevision) < 0)
    throw new JsonBodyError(400, "An expected page revision is required.");
  const { reason } = parseReasonFields(raw);
  const expectedPageRevision = Number(raw.expectedPageRevision);
  if (raw.action === "approve-lock")
    return { action: "approve-lock", ...location, sourceVersion: digest(raw.sourceVersion, "approving it"), pageVersion: digest(raw.pageVersion, "approving it"), expectedPageRevision, reason };
  if (raw.action === "unlock") return { action: "unlock", ...location, expectedPageRevision, reason };
  throw new JsonBodyError(400, "Choose approve-lock or unlock.");
}

export const POST = protectedRouteOperation({
  auth: "translator",
  rateLimit: "editorSmallWrite",
  body: { maxBytes: 16 * 1024, parse: parsePageAction },
  mapError: workbenchError,
  unexpectedErrorLabel: "Page review mutation failed",
  unexpectedErrorMessage: "Unable to change the page review.",
  operation: async ({ body, auth, actorEmail }) => {
    const denied = glossaryLocaleAccess(auth, body.locale);
    if (denied) return denied;
    getDataBackend();
    if (body.action === "unlock") {
      const lock = await unlockPage(getPublicDataReadAdapter(), { ...body, actor: actorEmail });
      return NextResponse.json({ ok: true, lock: await labelLock(body.locale, viewerOf(auth), lock), approved: 0, publication: [] });
    }
    const result = await approveAndLockPage(getPublicDataReadAdapter(), { ...body, actor: actorEmail }, {
      publications: (slug) => reviewPublicationTargets(body.kind, slug, body.locale),
    });
    const targets = reviewPublicationTargets(body.kind, result.lock.slug, body.locale);
    const publication = result.approved > 0 && targets.length ? await publishPublicCache({ targets, source: "manual" }) : [];
    return NextResponse.json({ ok: true, ...result, lock: await labelLock(body.locale, viewerOf(auth), result.lock), publication });
  },
});
