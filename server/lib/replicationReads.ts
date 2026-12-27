import type { QueryCtx } from "../../lib/postgres/runtime/server"
import type { Doc } from "../../lib/postgres/runtime/dataModel";
import { replicationArtistProjection } from "../../lib/postgres/runtime/projectionReads";
import { normalizeProfileAlias } from "../../lib/contributorProfileIdentity";
import { hasKnownCreator } from "../../src/features/effects/components/replicationCredit";
import { memoizedStorageUrls, resolveReplicationUrls } from "./replicationUrls";

function contributorArtistMatchSet(artistNames: readonly string[]): Set<string> {
  return new Set(
    artistNames
      .map((name) => normalizeProfileAlias(name))
      .filter((name) => hasKnownCreator(name)),
  );
}

function replicationMatchesArtistNames(
  row: { artist: string },
  matchNames: ReadonlySet<string>,
): boolean {
  return hasKnownCreator(row.artist) && matchNames.has(normalizeProfileAlias(row.artist));
}

export function selectReplicationsByArtistNames<Row extends { artist: string }>(
  rows: readonly Row[],
  artistNames: readonly string[],
): Row[] {
  const matchNames = contributorArtistMatchSet(artistNames);
  return matchNames.size === 0
    ? []
    : rows.filter((row) => replicationMatchesArtistNames(row, matchNames));
}

type ResolvableReplication = {
  storage_id?: string;
  thumbnail_storage_id?: string;
  preview_storage_id?: string;
  motion_storage_id?: string;
  motion_poster_storage_id?: string;
  url?: string;
  thumbnail_url?: string;
};

async function resolveRows<Row extends ResolvableReplication>(
  ctx: QueryCtx,
  rows: Row[],
) {
  const urls = memoizedStorageUrls(ctx);
  return Promise.all(
    rows.map(async (row) => {
      const resolved = await resolveReplicationUrls(urls, row);
      return { ...row, ...resolved };
    }),
  );
}

export const PUBLIC_SLUG_BATCH_LIMIT = 100;

function stripNullOptionalUrls<
  Row extends {
    url: string | null;
    thumbnail_url: string | null;
    preview_url: string | null;
    motion_url: string | null;
    motion_poster_url: string | null;
  },
>(rows: readonly Row[]) {
  return rows.flatMap((row) => {
    if (!row.url) return [];
    const {
      thumbnail_url,
      preview_url,
      motion_url,
      motion_poster_url,
      ...stored
    } = row;
    return [
      {
        ...stored,
        url: row.url,
        ...(thumbnail_url ? { thumbnail_url } : {}),
        ...(preview_url ? { preview_url } : {}),
        ...(motion_url ? { motion_url } : {}),
        ...(motion_poster_url ? { motion_poster_url } : {}),
      },
    ];
  });
}

export async function getBySlugsHandler(
  ctx: QueryCtx,
  args: { slugs: string[] },
) {
  const slugs = [...new Set(args.slugs)];
  if (slugs.length > PUBLIC_SLUG_BATCH_LIMIT) {
    throw new Error(`getBySlugs accepts at most ${PUBLIC_SLUG_BATCH_LIMIT} slugs`);
  }

  const selected = await ctx.db.getReplicationsBySlugs(slugs);
  const bySlug = new Map(selected.map((row) => [row.slug, row]));
  const rows: Doc<"replications">[] = [];
  for (const slug of slugs) {
    const found = bySlug.get(slug);
    if (found) rows.push(found);
  }
  const resolved = await resolveRows(ctx, rows);

  return stripNullOptionalUrls(resolved);
}

export async function getPublicByEffectHandler(
  ctx: QueryCtx,
  args: { effectSlug: string },
) {
  const rows = await ctx.db.getPublicReplicationsByEffect(args.effectSlug);
  const resolved = await resolveRows(ctx, rows);
  return stripNullOptionalUrls(resolved);
}

const PUBLIC_EFFECT_SHOWCASE_BATCH_LIMIT = 64;

export async function getPublicEffectShowcaseReplicationsHandler(
  ctx: QueryCtx,
  args: { effectSlugs: string[] },
) {
  const effectSlugs = [...new Set(args.effectSlugs)];
  if (effectSlugs.length === 0) return [];
  if (effectSlugs.length > PUBLIC_EFFECT_SHOWCASE_BATCH_LIMIT) {
    throw new Error(`getPublicEffectShowcaseReplications accepts at most ${PUBLIC_EFFECT_SHOWCASE_BATCH_LIMIT} effect slugs`);
  }
  const rows = await ctx.db.getPublicEffectShowcaseReplicationRows(effectSlugs);
  const resolved = await resolveRows(ctx, rows);
  return stripNullOptionalUrls(resolved);
}

export async function getAllHandler(ctx: QueryCtx) {
  return await ctx.db.query("replications").collect();
}

export async function getBySlugHandler(ctx: QueryCtx, args: { slug: string }) {
  const replication = await ctx.db
    .query("replications")
    .withIndex("by_slug", (q) => q.eq("slug", args.slug))
    .first();
  if (!replication) return null;

  const resolved = await resolveReplicationUrls(ctx, replication);
  return { ...replication, ...resolved };
}

export async function getReplicationsByEffectHandler(
  ctx: QueryCtx,
  args: { effect_slug: string },
) {
  const replications = await ctx.db
    .query("replications")
    .withIndex("by_effect", (q) => q.eq("effect_slug", args.effect_slug))
    .collect();
  return await resolveRows(ctx, replications);
}

export async function getByArtistHandler(ctx: QueryCtx, args: { artist: string }) {
  const replications = await ctx.db
    .query("replications")
    .withIndex("by_artist", (q) => q.eq("artist", args.artist))
    .collect();
  return await resolveRows(ctx, replications);
}

export async function getByArtistNamesHandler(
  ctx: QueryCtx,
  args: { artistNames: string[] },
) {
  const matchNames = contributorArtistMatchSet(args.artistNames);
  if (matchNames.size === 0) return [];

  const rows = await ctx.db.query("replications").collect();
  const matched = rows.filter((row) => replicationMatchesArtistNames(row, matchNames));
  return await resolveRows(ctx, matched);
}

const CONTRIBUTOR_ARTIST_SCAN_ROWS = 16_384;

export async function getByArtistNamesPageHandler(
  ctx: QueryCtx,
  args: { artistNames: string[]; cursor?: string },
) {
  const matchNames = contributorArtistMatchSet(args.artistNames);
  if (matchNames.size === 0) {
    return { items: [], cursor: "", isDone: true };
  }

  const result = await ctx.db.query("replications").select(replicationArtistProjection).paginate({
    cursor: args.cursor ?? null,
    numItems: CONTRIBUTOR_ARTIST_SCAN_ROWS,
  });
  const matchedIds = result.page
    .filter((row) => replicationMatchesArtistNames(row, matchNames))
    .map((row) => row._id);
  const matched = (await ctx.db.getMany("replications", matchedIds))
    .filter((row) => row !== null);

  return {
    items: await resolveRows(ctx, matched),
    cursor: result.continueCursor,
    isDone: result.isDone,
  };
}

export async function getPublicReplicationsHandler(ctx: QueryCtx) {
  const replications = await ctx.db.query("replications").collect();
  const orderByEffect = new Map<string, Map<string, number>>();
  const referencedSlugs = [
    ...new Set(
      replications
        .map((replication) => replication.effect_slug)
        .filter((slug): slug is string => Boolean(slug)),
    ),
  ];

  for (const slug of referencedSlugs) {
    const effect = await ctx.db
      .query("subjectiveEffects")
      .withIndex("by_slug", (q) => q.eq("slug", slug))
      .first();
    if (effect?.gallery_order && effect.gallery_order.length > 0) {
      orderByEffect.set(
        slug,
        new Map(effect.gallery_order.map((entry, index) => [entry, index])),
      );
    }
  }

  const urls = memoizedStorageUrls(ctx);
  return Promise.all(
    replications.map(async (replication) => {
      const resolved = await resolveReplicationUrls(urls, replication);
      const order_index = replication.effect_slug
        ? orderByEffect.get(replication.effect_slug)?.get(replication.slug)
        : undefined;
      return { ...replication, ...resolved, order_index };
    }),
  );
}

export async function resolveStorageUrlsHandler(
  ctx: QueryCtx,
  args: { storageIds: string[] },
) {
  return await Promise.all(
    args.storageIds.map((storageId) => ctx.storage.getUrl(storageId)),
  );
}
