import { NextResponse } from "next/server";
import { protectedRouteOperation } from "@/lib/http/protectedRouteOperation";
import { getDataBackend } from "@server/postgres/runtime/backend";
import { readTranslationCredit } from "@server/translation/translationCredit";
import { MEMBER_BODY_MAX_BYTES, parseMemberEmail, type MemberActionBody } from "../memberRoutes";
import { clearMemberCredit } from "../memberCredit";

export const runtime = "nodejs";

export const GET = protectedRouteOperation({
  auth: "admin",
  rateLimit: "editorPolledRead",
  unexpectedErrorLabel: "Member credit read failed",
  unexpectedErrorMessage: "Unable to read that member's credit name right now.",
  operation: async ({ request }) => {
    const { email } = parseMemberEmail({ email: new URL(request.url).searchParams.get("email") });
    getDataBackend();
    const credit = await readTranslationCredit(email);
    return NextResponse.json({ ok: true, email, ...credit }, { headers: { "Cache-Control": "private, no-store" } });
  },
});

export const POST = protectedRouteOperation<MemberActionBody, { email: string }>({
  auth: "admin",
  rateLimit: "editorSmallWrite",
  body: { maxBytes: MEMBER_BODY_MAX_BYTES, parse: parseMemberEmail },
  unexpectedErrorLabel: "Member credit clear failed",
  unexpectedErrorMessage: "Unable to clear that member's credit name right now.",
  operation: async ({ body }) => {
    getDataBackend();
    return NextResponse.json({ ok: true, email: body.email, ...(await clearMemberCredit(body.email)) });
  },
});
