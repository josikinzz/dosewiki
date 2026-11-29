import { NextResponse } from "next/server";
import { api } from "@server/postgres/runtime/api";
import { protectedRouteOperation } from "@/lib/http/protectedRouteOperation";
import { MEMBER_BODY_MAX_BYTES, parseMemberEmail, type MemberActionBody } from "../memberRoutes";
import { retireCreditAfterAccessChange } from "../memberCredit";

export const runtime = "nodejs";

export const POST = protectedRouteOperation<MemberActionBody, { email: string }>({
  auth: "admin",
  rateLimit: "editorSmallWrite",
  body: { maxBytes: MEMBER_BODY_MAX_BYTES, parse: parseMemberEmail },
  capabilities: [{ type: "dataWrite" }],
  unexpectedErrorLabel: "Failed to ban a member via Next route:",
  unexpectedErrorMessage: "Unable to ban that member right now.",
  operation: async ({ actorEmail, body, dataWrite }) => {
    if (!dataWrite) {
      throw new Error("Postgres write capability is required.");
    }

    await dataWrite.client.mutation(api.memberships.ban, {
      apiKey: dataWrite.adminKey,
      actorEmail,
      email: body.email,
    });

    const publication = await retireCreditAfterAccessChange(body.email);
    return NextResponse.json({ ok: true, email: body.email, publication });
  },
});
