import { NextResponse } from "next/server";

import { cronRoute } from "@server/http/cronAuthorization";
import { getDataBackend } from "@server/postgres/runtime/backend";
import { warmReviewInboxes } from "@server/translation/reviewInboxWarm";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

export const GET = cronRoute(async function GET() {
  getDataBackend();
  const run = await warmReviewInboxes();
  const failed = run.locales.some((locale) => locale.status === "failed");
  return NextResponse.json(run, { status: failed ? 500 : 200, headers: { "cache-control": "no-store" } });
});
