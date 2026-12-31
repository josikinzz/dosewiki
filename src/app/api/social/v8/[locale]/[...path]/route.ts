import { enforceRateLimit } from "@server/http/nextRateLimit";
import { isEffectIndex } from "@/config/siteFlavor";
import { isLocaleCode } from "@/i18n/localeRegistry.mjs";
import { loadCard } from "@lib/og/atlas/data";
import { renderCard } from "@lib/og/atlas/render";

export async function GET(
  request: Request,
  {
    params,
  }: {
    params: Promise<{ locale: string; path: string[] }>;
  },
) {
  const { locale, path } = await params;
  const missing = () => new Response(null, { status: 404 });
  if (
    isEffectIndex() ||
    !isLocaleCode(locale) ||
    path.length > 3 ||
    !path[path.length - 1]?.endsWith(".jpg")
  )
    return missing();
  const parts = [...path];
  parts[parts.length - 1] = parts[parts.length - 1].slice(0, -4);
  if (
    !parts.every(
      (part) =>
        /^[\p{L}\p{M}\p{N}_.'+()@ -]{1,200}$/u.test(part) &&
        !/^\.+$/.test(part),
    )
  )
    return missing();
  const limited = await enforceRateLimit(request, "publicContentApiRead");
  if (limited) return limited;
  const card = await loadCard(locale, parts);
  if (!card) return missing();
  const jpeg = await renderCard(card, locale);
  return new Response(new Uint8Array(jpeg), {
    headers: {
      "Content-Type": "image/jpeg",
      "Content-Length": String(jpeg.length),
      "Cache-Control":
        "public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
