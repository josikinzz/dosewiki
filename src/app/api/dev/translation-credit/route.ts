import { NextResponse } from "next/server";
import { protectedRouteOperation } from "@/lib/http/protectedRouteOperation";
import { JsonBodyError } from "@/lib/http/readJsonBody";
import { getDataBackend } from "@server/postgres/runtime/backend";
import { publishPublicCache } from "@server/next/publishPublicCache";
import { parseTranslationCreditName, readTranslationCredit, writeTranslationCredit } from "@server/translation/translationCredit";
import { creditError, TRANSLATION_CREDIT_TARGETS } from "./creditRoutes";

export const runtime = "nodejs";

type CreditBody = { displayName: string | null };

function parseCreditBody(raw: Record<string, unknown>): CreditBody {
  if (!raw || typeof raw !== "object" || !("displayName" in raw)) throw new JsonBodyError(400, "Send a display name, or null to turn credit off.");
  const parsed = parseTranslationCreditName(raw.displayName);
  if (!parsed.ok) throw new JsonBodyError(400, parsed.message);
  return { displayName: parsed.displayName };
}

export const GET = protectedRouteOperation({
  auth: "proofreader",
  rateLimit: "editorPolledRead",
  unexpectedErrorLabel: "Translation credit read failed",
  unexpectedErrorMessage: "Unable to read your translation credit setting.",
  operation: async ({ actorEmail }) => {
    getDataBackend();
    return NextResponse.json({ ok: true, ...(await readTranslationCredit(actorEmail)) }, { headers: { "Cache-Control": "private, no-store" } });
  },
});

export const POST = protectedRouteOperation({
  auth: "proofreader",
  rateLimit: "editorSmallWrite",
  body: { maxBytes: 2 * 1024, parse: parseCreditBody },
  mapError: creditError,
  unexpectedErrorLabel: "Translation credit write failed",
  unexpectedErrorMessage: "Unable to save your translation credit setting.",
  operation: async ({ actorEmail, body }) => {
    getDataBackend();
    const credit = await writeTranslationCredit(actorEmail, body.displayName);
    const publication = await publishPublicCache({ targets: TRANSLATION_CREDIT_TARGETS, source: "manual" });
    return NextResponse.json({ ok: true, ...credit, publication });
  },
});
