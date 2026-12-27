import { query } from "../lib/postgres/runtime/server";
import { ARTIST_VIEW_WITHHELD_EFFECT_SLUGS } from "../src/features/effects/gallery/galleryArtistIdentity";
import { replicationMediaBaseUrl } from "./lib/replicationUrls";

const withheldEffectSlugs = [...ARTIST_VIEW_WITHHELD_EFFECT_SLUGS];
const withheldSentinelSlug = withheldEffectSlugs[0] ?? "unspeakable-horrors";

export const getRows = query({
  args: {},
  handler: async (ctx) => {
    const rows = await ctx.db.getPublicArtistCreditRows(
      replicationMediaBaseUrl() !== null,
      withheldEffectSlugs,
    );
    return rows.map((row) => ({
      artist: row.artist,
      ...(row.artist_url ? { artist_url: row.artist_url } : {}),
      ...(row.has_artist_page ? {} : { effect_slug: withheldSentinelSlug }),
      url: "1",
    }));
  },
});
