import { NextResponse } from "next/server";

import { JsonBodyError } from "@/lib/http/readJsonBody";
import { protectedRouteOperation } from "@/lib/http/protectedRouteOperation";
import { getDataBackend } from "@server/postgres/runtime/backend";
import { glossaryChangeImpact, pendingDraftChanges } from "@server/translation/glossaryImpact";
import type { GlossaryImpactResponse } from "@/lib/glossary/glossaryApiTypes";
import { glossaryLocaleAccess, parseLocale, parseTerms } from "../glossaryRoutes";

export const runtime = "nodejs";

export const GET = protectedRouteOperation({
  auth: "translator",
  rateLimit: "editorPolledRead",
  unexpectedErrorLabel: "Failed to estimate a glossary retranslation via Next route:",
  unexpectedErrorMessage: "Unable to estimate what this approval retranslates right now.",
  operation: async ({ request, auth }) => {
    getDataBackend();
    const searchParams = new URL(request.url).searchParams;
    let locale: string;
    let terms: string[] | undefined;
    try {
      locale = parseLocale(searchParams.get("locale"));
      const requested = searchParams.getAll("term");
      terms = requested.length > 0 ? parseTerms(requested) : undefined;
    } catch (error) {
      if (error instanceof JsonBodyError) return NextResponse.json({ error: error.message }, { status: error.status });
      throw error;
    }
    const denied = glossaryLocaleAccess(auth, locale);
    if (denied) return denied;
    const impact = await glossaryChangeImpact(locale, await pendingDraftChanges(locale, terms));
    const body: GlossaryImpactResponse = {
      ok: true,
      locale,
      linked: impact.linked,
      total: impact.total,
      unlinked: impact.unlinked,
      terms: impact.terms,
    };
    return NextResponse.json(body);
  },
});
