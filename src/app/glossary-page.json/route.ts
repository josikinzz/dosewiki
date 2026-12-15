import { NextResponse } from "next/server";
import { enforceRateLimit } from "@server/http/nextRateLimit";
import {
  readPublicLanguageGlossary,
  readPublicLanguageGlossaryExamples,
  readPublicReferenceGlossary,
} from "@server/translation/publicGlossary";
import { glossaryLanguage } from "@/features/language-glossary/languageGlossary";
import { GLOSSARY_EXAMPLES_VIEW } from "@/lib/glossary/glossaryPageData.mjs";

export const runtime = "nodejs";
export const maxDuration = 300;

const CACHE_HEADERS = {
  "Cache-Control": "public, max-age=0, must-revalidate",
  "CDN-Cache-Control": "public, s-maxage=60, stale-while-revalidate=300",
  "X-Robots-Tag": "noindex",
};
const MISSING_HEADERS = {
  "Cache-Control": "public, max-age=0, must-revalidate",
  "CDN-Cache-Control": "public, s-maxage=60",
  "X-Robots-Tag": "noindex",
};
const UNAVAILABLE_HEADERS = {
  "Cache-Control": "no-store",
  "CDN-Cache-Control": "no-store",
  "X-Robots-Tag": "noindex",
  "Retry-After": "60",
};

export async function GET(request: Request) {
  const limited = await enforceRateLimit(request, "publicContentApiRead");
  if (limited) return limited;
  const params = new URL(request.url).searchParams;
  const locale = params.get("locale")?.trim() || "en";
  if (locale !== "en" && !glossaryLanguage(locale)) {
    return NextResponse.json({ error: "Unknown glossary language." }, { status: 400, headers: MISSING_HEADERS });
  }
  try {
    if (params.get("view") === GLOSSARY_EXAMPLES_VIEW) {
      const examples = locale === "en" ? {} : await readPublicLanguageGlossaryExamples(locale);
      return NextResponse.json({ examples }, { headers: CACHE_HEADERS });
    }
    if (locale === "en") {
      return NextResponse.json({ entries: await readPublicReferenceGlossary() }, { headers: CACHE_HEADERS });
    }
    const page = await readPublicLanguageGlossary(locale, { examples: true });
    if (!page) {
      return NextResponse.json({ error: "No glossary is published for this language." }, { status: 404, headers: MISSING_HEADERS });
    }
    return NextResponse.json({ entries: page.entries }, { headers: CACHE_HEADERS });
  } catch (error) {
    console.error("[glossary-page] Public glossary read failed", error);
    return NextResponse.json({ error: "The glossary could not be loaded. Please try again." }, { status: 503, headers: UNAVAILABLE_HEADERS });
  }
}
