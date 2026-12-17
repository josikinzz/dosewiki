import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { makeFunctionReference } from "@server/postgres/runtime/api";
import { assertDataWritesNotFrozen } from "@server/runtime/dataWriteFreeze";
import { JsonBodyError } from "@/lib/http/readJsonBody";
import { protectedRouteOperation } from "@/lib/http/protectedRouteOperation";
import { revalidateSavedPaths } from "../../../save-article/revalidateSavedPaths";

export const runtime = "nodejs";

const signOffMutation = makeFunctionReference<"mutation">("substanceIndex:signOffEditorialReviews");

const SLUG_RE = /^[a-z0-9][a-z0-9-]*$/;
const REVISION_RE = /^[A-Za-z0-9]{1,128}$/;
const REVIEW_SIGN_OFF_BATCH_MAX = 50;

type SignOffBody = { items?: unknown };
type ParsedSignOff = { items: Array<{ slug: string; publishedRevision: string }> };
type SignOffOutcome = {
  signed: string[];
  skipped: Array<{ slug: string; reason: string }>;
  reviews: Record<string, unknown>;
};

function parseSignOffBody(body: SignOffBody): ParsedSignOff {
  if (!Array.isArray(body.items) || body.items.length === 0 || body.items.length > REVIEW_SIGN_OFF_BATCH_MAX) {
    throw new JsonBodyError(400, `Choose between 1 and ${REVIEW_SIGN_OFF_BATCH_MAX} articles to confirm.`);
  }
  const items = body.items.map((value) => {
    const item = value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
    const slug = typeof item.slug === "string" ? item.slug.trim() : "";
    const publishedRevision = typeof item.publishedRevision === "string" ? item.publishedRevision : "";
    if (!SLUG_RE.test(slug) || !REVISION_RE.test(publishedRevision)) {
      throw new JsonBodyError(400, "Each article needs a valid slug and published revision.");
    }
    return { slug, publishedRevision };
  });
  return { items };
}

export const POST = protectedRouteOperation<SignOffBody, ParsedSignOff>({
  auth: "admin",
  rateLimit: "editorSmallWrite",
  body: { maxBytes: 32 * 1024, parse: parseSignOffBody },
  capabilities: [{ type: "dataWrite" }],
  unexpectedErrorLabel: "Failed to confirm review sign-offs via Next route:",
  unexpectedErrorMessage: "Unable to confirm those reviews right now.",
  operation: async ({ dataWrite, actorEmail, body }) => {
    if (!dataWrite) {
      throw new Error("Postgres write capability is required.");
    }
    assertDataWritesNotFrozen("substanceIndex:signOffEditorialReviews");
    const outcome = (await dataWrite.client.mutation(signOffMutation, {
      apiKey: dataWrite.getAdminIntentToken?.("editorArticleWrite") ?? dataWrite.adminKey,
      actorEmail,
      items: body.items,
    })) as SignOffOutcome;

    if (outcome.signed.length > 0) {
      revalidatePath("/about/coverage");
      await revalidateSavedPaths(outcome.signed.map((slug) => `/${slug}`), "manual");
    }

    return NextResponse.json({ ok: true, ...outcome });
  },
});
