import { NextResponse } from "next/server";
import { enforceRateLimit } from "@server/http/nextRateLimit";
import { isEffectIndex } from "@/config/siteFlavor";
import { loadSuggestionSource } from "@/features/article/suggestions/fields.server";

export async function GET(request: Request) {
  if (isEffectIndex()) return new NextResponse(null, { status: 404 });
  const limited = await enforceRateLimit(request, "publicContentApiRead");
  if (limited) return limited;
  const params = new URL(request.url).searchParams;
  try {
    const source = await loadSuggestionSource(params.get("slug"), params.get("locale"));
    if (!source) return NextResponse.json({ error: "Article not found." }, { status: 404 });
    return NextResponse.json(source, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("Failed to load the public article for editing", error);
    return NextResponse.json({ error: "Could not load the article for editing." }, { status: 503 });
  }
}
