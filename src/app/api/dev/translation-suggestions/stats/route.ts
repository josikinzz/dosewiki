import { NextResponse } from "next/server";
import { protectedRouteOperation } from "@/lib/http/protectedRouteOperation";
import { JsonBodyError } from "@/lib/http/readJsonBody";
import { getDataBackend } from "@server/postgres/runtime/backend";
import { readProofreaderStats } from "@server/translation/suggestionStore";

export const runtime = "nodejs";

export const GET = protectedRouteOperation({
  auth: "admin",
  rateLimit: "editorPolledRead",
  unexpectedErrorLabel: "Proofreader stats read failed",
  unexpectedErrorMessage: "Unable to read proofreading records right now.",
  operation: async ({ request }) => {
    const raw = new URL(request.url).searchParams.get("email");
    const email = raw?.trim().toLowerCase() || undefined;
    if (email && (email.length > 320 || !email.includes("@"))) throw new JsonBodyError(400, "Choose a member.");
    getDataBackend();
    return NextResponse.json({ ok: true, stats: await readProofreaderStats(email) }, { headers: { "Cache-Control": "private, no-store" } });
  },
});
