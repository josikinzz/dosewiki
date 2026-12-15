import { NextResponse } from "next/server";
import { z } from "zod";
import { isEffectIndex } from "@/config/siteFlavor";
import { loadSuggestionSource } from "@/features/article/suggestions/fields.server";
import { changedFields, suggestionDetails } from "@/features/article/suggestions/suggestion";

import { JsonBodyError, readJsonBody } from "@/lib/http/readJsonBody";
import type { ArticleFeedbackInput } from "@/features/article/feedback/articleFeedback";
import {
  ArticleFeedbackStorageConfigurationError,
  ArticleFeedbackValidationError,
  getArticleFeedbackIpHashSecret,
  getPublicArticleFeedbackStore,
} from "@/features/article/feedback/articleFeedbackStore.server";
import { enforceRateLimit, getClientIp } from "@server/http/nextRateLimit";

export const runtime = "nodejs";

const MAX_FEEDBACK_PAYLOAD_BYTES = 32 * 1024;

type PublicFeedbackBody = {
  edit?: unknown;
  substance_slug?: unknown;
  substance_title?: unknown;
  category?: unknown;
  importance?: unknown;
  details?: unknown;
  source_url?: unknown;
  contact_email?: unknown;
  honeypot?: unknown;
  website?: unknown;
};

export async function POST(request: Request) {
  const rateLimited = await enforceRateLimit(request, "publicArticleFeedbackSubmit");
  if (rateLimited) {
    return rateLimited;
  }

  try {
    const rawBody = await readJsonBody<PublicFeedbackBody>(request, {
      maxBytes: MAX_FEEDBACK_PAYLOAD_BYTES,
    });
    if (!rawBody || typeof rawBody !== "object" || Array.isArray(rawBody)) {
      throw new JsonBodyError(400, "Expected an article feedback form.");
    }
    const body = parseFeedbackBody(rawBody, request);
    if (rawBody.edit !== undefined) {
      if (isEffectIndex()) return new NextResponse(null, { status: 404 });
      await applySuggestion(body, rawBody.edit);
    }
    const store = await getPublicArticleFeedbackStore();
    const row = await store.create(body, {
      ip: getClientIp(request),
      ip_hash_secret: getArticleFeedbackIpHashSecret(),
    });

    return NextResponse.json(
      { ok: true, id: row.id, status: "received" },
      { status: 202 },
    );
  } catch (error) {
    if (error instanceof JsonBodyError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }

    if (error instanceof ArticleFeedbackValidationError) {
      return NextResponse.json(
        { error: "Feedback validation failed.", errors: error.errors },
        { status: 400 },
      );
    }

    if (error instanceof ArticleFeedbackStorageConfigurationError) {
      return NextResponse.json({ error: error.message }, { status: 503 });
    }

    console.error("Failed to receive article feedback:", error);
    return NextResponse.json(
      { error: "Unable to receive feedback right now." },
      { status: 500 },
    );
  }
}

const suggestion = z.strictObject({
  locale: z.string(),
  revision: z.string().regex(/^[a-f0-9]{64}$/),
  changes: z.array(z.strictObject({ path: z.string(), next: z.string() })).min(1),
  note: z.string().max(500),
});

// Only the server supplies the published side of the diff. No client-supplied
// field path is ever used to access or write a document.
async function applySuggestion(body: ArticleFeedbackInput, input: unknown) {
  const parsed = suggestion.safeParse(input);
  if (!parsed.success) throw new JsonBodyError(400, "Invalid edit suggestion.");
  const { locale, revision, changes, note } = parsed.data;
  const source = await loadSuggestionSource(body.substance_slug, locale);
  if (!source) throw new JsonBodyError(404, "Article not found.");
  if (revision !== source.revision) {
    throw new JsonBodyError(409, "The article changed. Copy your edits and reload to compare the new wording.");
  }
  const drafts = new Map(changes.map(({ path, next }) => [path, next]));
  const edits = changedFields(source.fields, drafts);
  if (edits.length !== changes.length) {
    throw new JsonBodyError(400, "Choose a different value for each editable field.");
  }
  body.substance_title = source.title;
  body.details = suggestionDetails(source, edits, note).details;
  body.importance = edits.some(({ section }) => ["dosage", "interactions", "harm_potential"].includes(section)) ? "high" : "normal";
  body.category = edits.every(({ text }) => !text) ? "missing" : "inaccurate";
}

function parseFeedbackBody(body: PublicFeedbackBody, request: Request): ArticleFeedbackInput {
  return {
    substance_slug: asString(body.substance_slug),
    substance_title: asString(body.substance_title),
    category: asString(body.category),
    importance: asString(body.importance),
    details: asString(body.details),
    source_url: asString(body.source_url),
    contact_email: asString(body.contact_email),
    honeypot: asString(body.honeypot) || asString(body.website),
    user_agent: request.headers.get("user-agent") ?? undefined,
  };
}

function asString(value: unknown): string {
  return typeof value === "string" ? value : "";
}
