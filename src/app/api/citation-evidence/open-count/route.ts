import { NextResponse } from "next/server";
import { api } from "@server/postgres/runtime/api";
import { citationEvidenceRouteOperation } from "../_shared";

export const runtime = "nodejs";

export const GET = citationEvidenceRouteOperation({
  rateLimit: "diagnosticRead",
  unexpectedErrorLabel: "Failed to count open citation articles via Next route:",
  unexpectedErrorMessage: "Unable to count open citation articles right now.",
  operation: async ({ actorEmail, dataWrite }) => {
    const count = await dataWrite.client.query(
      api.citationEvidence.getOpenArticleCount,
      {
        apiKey: dataWrite.getAdminIntentToken?.("citationEvidenceReview") ?? dataWrite.adminKey,
        actorEmail,
      },
    );
    return NextResponse.json({ ok: true, count });
  },
});
