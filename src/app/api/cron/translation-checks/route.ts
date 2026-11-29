import { NextResponse } from "next/server";

import { cronRoute } from "@server/http/cronAuthorization";
import { getPublicDataReadAdapter } from "@server/data/publicData.reads";
import { getDataBackend } from "@server/postgres/runtime/backend";
import { runConsistencyChecks } from "@server/translation/consistencyChecks";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

export const GET = cronRoute(async function GET() {
  getDataBackend();
  const run = await runConsistencyChecks(getPublicDataReadAdapter(), { apiKey: process.env.OPENROUTER_API_KEY || undefined });
  return NextResponse.json(run, { headers: { "cache-control": "no-store" } });
});
