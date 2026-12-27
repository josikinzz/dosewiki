import { losslessSelectList } from "../documentCodec";
import { fromProjectedRow, fromTableRow } from "./dbRows";
import type { Doc } from "./dataModel";
import {
  publicArtistCreditColumns,
  publicAudioReplicationColumns,
  publicContributorIdentityColumns,
  publicEffectProjectionColumns,
  publicEffectShowcaseReplicationColumns,
  publicGalleryMembershipColumns,
  publicGalleryPageProjection,
  publicGlossaryUsageArticleColumns,
  publicPlaylistCandidateColumns,
  publicSitemapReplicationColumns,
  publicTranslationReplicationColumns,
  publicTripReportContributorColumns,
  publicTripReportPreviewColumns,
  publishedArticleIndexColumns,
  publishedBlogIndexColumns,
  type PublicArtistCreditSummaryRow,
  type PublicArtistTaxonomyRow,
  type PublicAudioReplicationRow,
  type PublicContributorIdentityRow,
  type PublicEffectGalleryPositionRow,
  type PublicEffectProjection,
  type PublicEffectProjectionRow,
  type PublicEffectReplicationPage,
  type PublicEffectShowcaseReplicationRow,
  type PublicGalleryMembershipRow,
  type PublicGlossaryUsageArticleRow,
  type PublicGalleryPageRow,
  type PublicOverviewCounts,
  type PublicPlaylistCandidateRow,
  type PublicProjectionReads,
  type PublicSitemapReplicationRow,
  type PublicTranslationReplicationRow,
  type PublicTripReportBrowseRow,
  type PublicTripReportContributorRow,
  type PublicTripReportPreviewRow,
  type PublishedArticleIndexRow,
  type PublishedBlogIndexRow,
} from "./projectionReads";
import { buildStemLikePredicates, SubstanceProjectionReader } from "./dbSubstanceReads";

const PUBLISHABLE_REPLICATION_SQL = `
  COALESCE(to_jsonb("role") #>> '{}', 'replication') = 'replication'
  AND COALESCE(to_jsonb("publication_state") #>> '{}', 'published') = 'published'
  AND (to_jsonb("replication_status") #>> '{}') IS DISTINCT FROM 'not-replication'
  AND (to_jsonb("type") #>> '{}') IN ('image', 'video', 'audio')
`;

export class PublicProjectionReader extends SubstanceProjectionReader implements PublicProjectionReads {
  async getPublicCopyBlocksByKeys(keys: readonly string[]): Promise<Doc<"copyBlocks">[]> {
    if (keys.length === 0) return [];
    const result = await this.client.query(
      `SELECT ${losslessSelectList("copyBlocks")} FROM "copyBlocks" WHERE "key" = ANY($1::text[]) ORDER BY "_creationTime" ASC, "_id" ASC`,
      [keys],
    );
    return result.rows.map((row) => fromTableRow("copyBlocks", row));
  }

  async getPublicOverviewCounts(): Promise<PublicOverviewCounts> {
    const result = await this.client.query(
      `SELECT
         (SELECT count(*)::int FROM "substanceIndex"
           WHERE COALESCE(to_jsonb("priority") #>> '{}', 'normal') NOT IN ('low', 'hide_for_now')) AS "substanceCount",
         (SELECT count(*)::int FROM "subjectiveEffects") AS "effectCount",
         (SELECT count(*)::int FROM "tripReports") AS "reportCount",
         (SELECT count(*)::int FROM "replications"
           WHERE COALESCE(to_jsonb("role") #>> '{}', 'replication') = 'replication'
             AND COALESCE(to_jsonb("publication_state") #>> '{}', 'published') = 'published'
             AND (to_jsonb("replication_status") #>> '{}') IS DISTINCT FROM 'not-replication'
             AND (to_jsonb("type") #>> '{}') IN ('image', 'video', 'audio')) AS "replicationCount",
         EXISTS (
           SELECT 1 FROM "siteConfig"
           WHERE (to_jsonb("key") #>> '{}') = 'about'
             AND (length(COALESCE("aboutMarkdown", '')) > 0
               OR length(COALESCE("aboutSubtitle", '')) > 0)
         ) AS "aboutConfigured",
         COALESCE((
           SELECT jsonb_array_length(COALESCE("categories", '[]'::jsonb))
           FROM "indexLayouts"
           WHERE (to_jsonb("type") #>> '{}') = 'psychoactive'
           ORDER BY "_creationTime" ASC, "_id" COLLATE "C" ASC
           LIMIT 1
         ), 0)::int AS "psychoactiveCategoryCount"`,
    );
    const row = result.rows[0];
    return {
      substanceCount: Number(row.substanceCount),
      effectCount: Number(row.effectCount),
      reportCount: Number(row.reportCount),
      replicationCount: Number(row.replicationCount),
      aboutConfigured: row.aboutConfigured === true,
      psychoactiveCategoryCount: Number(row.psychoactiveCategoryCount),
    };
  }

  async getPublicArtistTaxonomyByKeys(keys: readonly string[]): Promise<PublicArtistTaxonomyRow[]> {
    if (keys.length === 0) return [];
    const result = await this.client.query(
      'SELECT "key", "primary_type", "artist_type_tags" FROM "replicationArtistTaxonomy" WHERE "key" = ANY($1::text[])',
      [keys],
    );
    return result.rows.map((row) => ({
      key: row.key as string,
      primary_type: row.primary_type,
      artist_type_tags: row.artist_type_tags,
    }));
  }

  async getPublicContributorIdentities(lookupKeys?: readonly string[]): Promise<PublicContributorIdentityRow[]> {
    if (lookupKeys?.length === 0) return [];
    const normalizedKeys = lookupKeys?.map((key) => key.trim().toUpperCase()).filter(Boolean);
    const where = normalizedKeys
      ? `WHERE "mergedIntoProfileId" IS NULL AND (
          upper(btrim("key")) = ANY($1::text[])
          OR EXISTS (
            SELECT 1 FROM jsonb_array_elements_text(COALESCE("aliases", '[]'::jsonb)) AS alias(value)
            WHERE upper(btrim(alias.value)) = ANY($1::text[])
          )
        )`
      : `WHERE "mergedIntoProfileId" IS NULL`;
    const result = await this.client.query(
      `SELECT ${losslessSelectList("contributorProfiles", publicContributorIdentityColumns)} FROM "contributorProfiles" ${where} ORDER BY "_creationTime" ASC, "_id" ASC`,
      normalizedKeys ? [normalizedKeys] : [],
    );
    return result.rows.map((row) => fromProjectedRow("contributorProfiles", publicContributorIdentityColumns, row));
  }

  async getPublicEffectProjection<Projection extends PublicEffectProjection>(
    projection: Projection,
    slugs?: readonly string[],
  ): Promise<PublicEffectProjectionRow<Projection>[]> {
    if (slugs?.length === 0) return [];
    const fields: (typeof publicEffectProjectionColumns)[Projection] = publicEffectProjectionColumns[projection];
    const predicates = [
      ...(slugs ? ['"slug" = ANY($1::text[])'] : []),
      ...(projection === "audio"
        ? [`jsonb_typeof("audio_replications") = 'array' AND jsonb_array_length("audio_replications") > 0`]
        : []),
    ];
    const where = predicates.length > 0 ? `WHERE ${predicates.join(" AND ")}` : "";
    const result = await this.client.query(
      `SELECT ${losslessSelectList("subjectiveEffects", fields)} FROM "subjectiveEffects" ${where} ORDER BY "_creationTime" ASC, "_id" ASC`,
      slugs ? [slugs] : [],
    );
    return result.rows.map((row) =>
      fromProjectedRow<"subjectiveEffects", (typeof publicEffectProjectionColumns)[Projection][number]>("subjectiveEffects", fields, row));
  }

  async getPublicTripReportBrowseRows(excerptSourceLength: number): Promise<PublicTripReportBrowseRow[]> {
    const result = await this.client.query(
      String.raw`SELECT ${losslessSelectList("tripReports", publicTripReportPreviewColumns)},
         left(regexp_replace(concat_ws(' ', "introduction", (
           SELECT string_agg(entry.value->>'description', ' ' ORDER BY timeline.phase, entry.position)
           FROM (VALUES (1, "onset"), (2, "peak"), (3, "offset")) AS timeline(phase, entries)
           CROSS JOIN LATERAL jsonb_array_elements(
             CASE WHEN jsonb_typeof(timeline.entries) = 'array' THEN timeline.entries ELSE '[]'::jsonb END
           ) WITH ORDINALITY AS entry(value, position)
         ), "conclusion"), '[\t\n\v\f\r \u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]+', ' ', 'g'), $1::int) AS "excerpt_source"
       FROM "tripReports"
       ORDER BY "_creationTime" ASC, "_id" COLLATE "C" ASC`,
      [excerptSourceLength],
    );
    return result.rows.map((row) => ({
      ...fromProjectedRow("tripReports", publicTripReportPreviewColumns, row),
      excerpt_source: typeof row.excerpt_source === "string" ? row.excerpt_source : null,
    }));
  }

  async getPublicGalleryMembershipRows(): Promise<PublicGalleryMembershipRow[]> {
    const result = await this.client.query(
      `SELECT ${losslessSelectList("replications", publicGalleryMembershipColumns)}
       FROM "replications"
       ORDER BY "_creationTime" ASC, "_id" ASC`,
    );
    return result.rows.map((row) => fromProjectedRow("replications", publicGalleryMembershipColumns, row));
  }

  async getPublicTranslationReplicationRows(hasMediaBaseUrl: boolean): Promise<PublicTranslationReplicationRow[]> {
    const result = await this.client.query(
      String.raw`SELECT ${losslessSelectList("replications", publicTranslationReplicationColumns)}
       FROM "replications"
       WHERE COALESCE(to_jsonb("role") #>> '{}', 'replication') = 'replication'
         AND COALESCE(to_jsonb("publication_state") #>> '{}', 'published') = 'published'
         AND (to_jsonb("replication_status") #>> '{}') IS DISTINCT FROM 'not-replication'
         AND (to_jsonb("type") #>> '{}') IN ('image', 'video', 'audio')
         AND (
           COALESCE("url", '') <> ''
           OR ($1::boolean AND "r2_key" ~ '^media/sha256/([0-9a-f]{2})/\1[0-9a-f]{62}\.[a-z0-9]{2,5}$')
           OR (
             COALESCE("storage_id", '') <> ''
             AND "storage_id" NOT LIKE 'placeholder-%'
             AND EXISTS (
               SELECT 1 FROM "storageObjects" s
               WHERE s."storage_id" = "replications"."storage_id"
                 AND COALESCE(s."url", '') <> ''
             )
           )
         )
       ORDER BY "_creationTime" ASC, "_id" COLLATE "C" ASC`,
      [hasMediaBaseUrl],
    );
    return result.rows.map((row) => fromProjectedRow("replications", publicTranslationReplicationColumns, row));
  }

  async getReplicationsBySlugs(slugs: readonly string[]): Promise<Doc<"replications">[]> {
    if (slugs.length === 0) return [];
    const result = await this.client.query(
      `SELECT DISTINCT ON ("slug" COLLATE "C") ${losslessSelectList("replications")}
       FROM "replications" WHERE "slug" COLLATE "C" = ANY($1::text[])
       ORDER BY "slug" COLLATE "C", "_creationTime" ASC, "_id" COLLATE "C" ASC`,
      [slugs],
    );
    return result.rows.map((row) => fromTableRow("replications", row));
  }

  async getPublicEffectGalleryPositions(
    effectSlugs: readonly string[],
    slugs: readonly string[],
  ): Promise<PublicEffectGalleryPositionRow[]> {
    if (effectSlugs.length === 0 || slugs.length === 0) return [];
    const result = await this.client.query(
      `SELECT "effect"."slug" AS "effect_slug", "entry"."value" #>> '{}' AS "slug", max("entry"."position")::int - 1 AS "position"
       FROM (
         SELECT DISTINCT ON ("slug" COLLATE "C") "slug", "gallery_order"
         FROM "subjectiveEffects" WHERE "slug" COLLATE "C" = ANY($1::text[])
         ORDER BY "slug" COLLATE "C", "_creationTime" ASC, "_id" COLLATE "C" ASC
       ) AS "effect"
       CROSS JOIN LATERAL jsonb_array_elements(
         CASE WHEN jsonb_typeof("effect"."gallery_order") = 'array' THEN "effect"."gallery_order" ELSE '[]'::jsonb END
       ) WITH ORDINALITY AS "entry"("value", "position")
       WHERE jsonb_typeof("entry"."value") = 'string' AND ("entry"."value" #>> '{}') COLLATE "C" = ANY($2::text[])
       GROUP BY "effect"."slug", "entry"."value" #>> '{}'`,
      [effectSlugs, slugs],
    );
    return result.rows.map((row) => ({
      effect_slug: String(row.effect_slug),
      slug: String(row.slug),
      position: Number(row.position),
    }));
  }

  async getPublicEffectReplicationPage(args: { effectSlug: string; cursor?: string; limit: number }): Promise<PublicEffectReplicationPage> {
    const prefix = "effect-replications:";
    let after: { effectSlug: string; _creationTime: number; _id: string } | null = null;
    if (args.cursor) {
      try {
        if (!args.cursor.startsWith(prefix)) throw new Error();
        after = JSON.parse(args.cursor.slice(prefix.length));
        if (!after || after.effectSlug !== args.effectSlug ||
          typeof after._creationTime !== "number" || !Number.isFinite(after._creationTime) ||
          typeof after._id !== "string" || after._id.length === 0) throw new Error();
      } catch {
        throw new Error("Invalid effect replication cursor.");
      }
    }
    const limit = Number.isFinite(args.limit) ? Math.min(Math.max(Math.floor(args.limit), 1), 64) : 64;
    const params: unknown[] = [args.effectSlug];
    const continuation = after
      ? (params.push(after._creationTime, after._id), 'AND ("_creationTime", "_id" COLLATE "C") > ($2, $3::text COLLATE "C")')
      : "";
    params.push(limit + 1);
    const result = await this.client.query(
      `SELECT ${losslessSelectList("replications", publicGalleryPageProjection.columns)} FROM "replications"
       WHERE ("effect_slug" COLLATE "C" = $1::text COLLATE "C" OR "effect_tags" @> jsonb_build_array($1::text))
       ${continuation}
       ORDER BY "_creationTime" ASC, "_id" COLLATE "C" ASC LIMIT $${params.length}`,
      params,
    );
    const page = result.rows.slice(0, limit);
    const last = page[page.length - 1];
    return {
      page: page.map((row) => fromProjectedRow("replications", publicGalleryPageProjection.columns, row)),
      continueCursor: last
        ? prefix + JSON.stringify({ effectSlug: args.effectSlug, _creationTime: last._creationTime, _id: last._id })
        : (args.cursor ?? ""),
      isDone: result.rows.length <= limit,
    };
  }

  async getPublicEffectCreditsByNames(names: readonly string[]): Promise<PublicEffectProjectionRow<"credits">[]> {
    if (names.length === 0) return [];
    const result = await this.client.query(
      `SELECT ${losslessSelectList("subjectiveEffects", publicEffectProjectionColumns.credits)} FROM "subjectiveEffects"
       WHERE EXISTS (SELECT 1 FROM jsonb_array_elements_text(COALESCE("contributors", '[]'::jsonb)) AS credit(name)
         WHERE lower(btrim(credit.name)) = ANY($1::text[]))
       ORDER BY "_creationTime" ASC, "_id" ASC`,
      [names],
    );
    return result.rows.map((row) => fromProjectedRow("subjectiveEffects", publicEffectProjectionColumns.credits, row));
  }

  async getPublicArtistCreditRows(
    hasMediaBaseUrl: boolean,
    withheldEffectSlugs: readonly string[],
  ): Promise<PublicArtistCreditSummaryRow[]> {
    const result = await this.client.query(
      `SELECT
         (array_agg("artist" ORDER BY "_creationTime" ASC, "_id" ASC))[1] AS "artist",
         (array_agg(NULLIF(btrim("artist_url"), '') ORDER BY "_creationTime" ASC, "_id" ASC)
           FILTER (WHERE NULLIF(btrim("artist_url"), '') IS NOT NULL))[1] AS "artist_url",
         bool_or(COALESCE("effect_slug", '') <> ALL($2::text[])) AS "has_artist_page"
       FROM "replications"
       WHERE COALESCE(to_jsonb("role") #>> '{}', 'replication') = 'replication'
         AND COALESCE(to_jsonb("publication_state") #>> '{}', 'published') = 'published'
         AND (to_jsonb("replication_status") #>> '{}') IS DISTINCT FROM 'not-replication'
         AND (to_jsonb("type") #>> '{}') IN ('image', 'video', 'audio')
         AND NULLIF(btrim(COALESCE("artist", '')), '') IS NOT NULL
         AND (
           ($1::boolean
             AND "r2_key" ~ '^media/sha256/[0-9a-f]{2}/[0-9a-f]{64}\\.[a-z0-9]{2,5}$'
             AND substring("r2_key" FROM 14 FOR 2) = substring("r2_key" FROM 17 FOR 2))
           OR (
             "storage_id" IS NOT NULL AND "storage_id" <> '' AND "storage_id" NOT LIKE 'placeholder-%'
             AND EXISTS (
               SELECT 1 FROM "storageObjects" s
               WHERE s."storage_id" = "replications"."storage_id"
                 AND s."url" IS NOT NULL AND s."url" <> ''
             )
           )
           OR ("url" IS NOT NULL AND "url" <> '')
         )
       GROUP BY lower(btrim("artist"))
       ORDER BY min("_creationTime") ASC, min("_id") ASC`,
      [hasMediaBaseUrl, [...withheldEffectSlugs]],
      `SELECT ${losslessSelectList("replications", publicArtistCreditColumns)} FROM "replications"
       WHERE ${PUBLISHABLE_REPLICATION_SQL}
       ORDER BY "_creationTime" ASC, "_id" ASC`,
    );
    return result.rows.map((row) => ({
      artist: String(row.artist),
      ...(typeof row.artist_url === "string" && row.artist_url.length > 0 ? { artist_url: row.artist_url } : {}),
      has_artist_page: row.has_artist_page === true,
    }));
  }

  async getPublicGlossaryUsageEffectRows(stems?: readonly string[]): Promise<Doc<"subjectiveEffects">[]> {
    const params: unknown[] = [];
    const predicates = buildStemLikePredicates(
      `concat_ws(' ', "name", "summary", "description_raw", "analysis_raw", "style_variations_raw", "personal_commentary_raw")`,
      stems,
      params,
    );
    const where = predicates.length > 0 ? `WHERE ${predicates.join(" AND ")}` : "";
    const result = await this.client.query(
      `SELECT ${losslessSelectList("subjectiveEffects")}
       FROM "subjectiveEffects" ${where}
       ORDER BY "_creationTime" ASC, "_id" ASC`,
      params,
    );
    return result.rows.map((row) => fromTableRow("subjectiveEffects", row));
  }

  async getPublicGlossaryUsageArticleRows(stems?: readonly string[]): Promise<PublicGlossaryUsageArticleRow[]> {
    const params: unknown[] = [];
    const predicates = [
      `"status" IS DISTINCT FROM 'draft'`,
      `"publication_status" = 'published'`,
      `"kind" IS DISTINCT FROM 'blog'`,
      ...buildStemLikePredicates(
        `concat_ws(' ', "title", "shortDescription", "body_raw")`,
        stems,
        params,
      ),
    ];
    const result = await this.client.query(
      `SELECT ${losslessSelectList("effectIndexArticles", publicGlossaryUsageArticleColumns)}
       FROM "effectIndexArticles"
       WHERE ${predicates.join(" AND ")}
       ORDER BY "_creationTime" ASC, "_id" ASC`,
      params,
    );
    return result.rows.map((row) => fromProjectedRow("effectIndexArticles", publicGlossaryUsageArticleColumns, row));
  }

  async getPublicAudioReplicationRows(): Promise<PublicAudioReplicationRow[]> {
    const result = await this.client.query(
      `SELECT ${losslessSelectList("replications", publicAudioReplicationColumns)}
       FROM "replications"
       WHERE (to_jsonb("type") #>> '{}') = 'audio'
         AND ${PUBLISHABLE_REPLICATION_SQL}
       ORDER BY "_creationTime" ASC, "_id" COLLATE "C" ASC`,
    );
    return result.rows.map((row) => fromProjectedRow("replications", publicAudioReplicationColumns, row));
  }

  async searchPublicPlaylistCandidateRows(args: {
    words: readonly string[];
    limit: number;
    offset: number;
  }): Promise<PublicPlaylistCandidateRow[]> {
    const limit = Number.isFinite(args.limit) ? Math.min(Math.max(Math.floor(args.limit), 1), 256) : 64;
    const offset = Number.isFinite(args.offset) ? Math.max(Math.floor(args.offset), 0) : 0;
    const params: unknown[] = [];
    const wordClauses = args.words.map((word) => {
      params.push(`%${word.replace(/[\\%_]/g, "\\$&")}%`);
      return `lower(concat_ws(' ', COALESCE("title", ''), COALESCE("artist", ''), COALESCE("slug", ''))) LIKE $${params.length} ESCAPE '\\'`;
    });
    const whereExtra = wordClauses.length > 0 ? `AND ${wordClauses.join(" AND ")}` : "";
    params.push(limit, offset);
    const result = await this.client.query(
      `SELECT ${losslessSelectList("replications", publicPlaylistCandidateColumns)}
       FROM "replications"
       WHERE ${PUBLISHABLE_REPLICATION_SQL}
         AND (to_jsonb("type") #>> '{}') IN ('image', 'video')
         AND COALESCE("showcase_excluded", false) = false
         ${whereExtra}
       ORDER BY COALESCE("created_at", '') DESC, "slug" COLLATE "C" ASC
       LIMIT $${params.length - 1} OFFSET $${params.length}`,
      params,
    );
    return result.rows.map((row) => fromProjectedRow("replications", publicPlaylistCandidateColumns, row));
  }

  async getPublicPlaylistCandidateRowsBySlugs(slugs: readonly string[]): Promise<PublicPlaylistCandidateRow[]> {
    if (slugs.length === 0) return [];
    const result = await this.client.query(
      `SELECT DISTINCT ON ("slug" COLLATE "C") ${losslessSelectList("replications", publicPlaylistCandidateColumns)}
       FROM "replications"
       WHERE "slug" COLLATE "C" = ANY($1::text[])
         AND ${PUBLISHABLE_REPLICATION_SQL}
         AND (to_jsonb("type") #>> '{}') IN ('image', 'video')
         AND COALESCE("showcase_excluded", false) = false
       ORDER BY "slug" COLLATE "C", "_creationTime" DESC, "_id" COLLATE "C" DESC`,
      [slugs],
    );
    return result.rows.map((row) => fromProjectedRow("replications", publicPlaylistCandidateColumns, row));
  }

  async getPublicSitemapReplicationRows(): Promise<PublicSitemapReplicationRow[]> {
    const result = await this.client.query(
      `SELECT ${losslessSelectList("replications", publicSitemapReplicationColumns)}
       FROM "replications"
       WHERE ${PUBLISHABLE_REPLICATION_SQL}
       ORDER BY "_creationTime" ASC, "_id" COLLATE "C" ASC`,
    );
    return result.rows.map((row) => fromProjectedRow("replications", publicSitemapReplicationColumns, row));
  }

  async getPublicReplicationsByEffect(effectSlug: string): Promise<Doc<"replications">[]> {
    const result = await this.client.query(
      `SELECT * FROM (
         SELECT DISTINCT ON ("slug" COLLATE "C") ${losslessSelectList("replications")}
         FROM "replications"
         WHERE ("effect_slug" COLLATE "C" = $1::text COLLATE "C" OR "effect_tags" @> jsonb_build_array($1::text))
           AND ${PUBLISHABLE_REPLICATION_SQL}
         ORDER BY "slug" COLLATE "C", "_creationTime" ASC, "_id" COLLATE "C" ASC
       ) AS "deduped"
       ORDER BY "_creationTime" ASC, "_id" COLLATE "C" ASC`,
      [effectSlug],
    );
    return result.rows.map((row) => fromTableRow("replications", row));
  }

  async getPublicEffectShowcaseReplicationRows(effectSlugs: readonly string[]): Promise<PublicEffectShowcaseReplicationRow[]> {
    if (effectSlugs.length === 0) return [];
    const result = await this.client.query(
      `SELECT * FROM (
         SELECT DISTINCT ON ("slug" COLLATE "C") ${losslessSelectList("replications", publicEffectShowcaseReplicationColumns)}
         FROM "replications"
         WHERE (
           "effect_slug" COLLATE "C" = ANY($1::text[])
           OR (jsonb_typeof("effect_tags") = 'array' AND "effect_tags" ?| $1::text[])
         )
           AND ${PUBLISHABLE_REPLICATION_SQL}
         ORDER BY "slug" COLLATE "C", "_creationTime" ASC, "_id" COLLATE "C" ASC
       ) AS "deduped"
       ORDER BY "_creationTime" ASC, "_id" COLLATE "C" ASC`,
      [effectSlugs],
    );
    return result.rows.map((row) => fromProjectedRow("replications", publicEffectShowcaseReplicationColumns, row));
  }

  async getPublicDisplayableArtistNames(): Promise<string[]> {
    const result = await this.client.query(
      `SELECT DISTINCT "artist"
       FROM "replications"
       WHERE ${PUBLISHABLE_REPLICATION_SQL}
         AND COALESCE("effect_slug", '') <> 'unspeakable-horrors'
       ORDER BY "artist" ASC`,
    );
    return result.rows.map((row) => String(row.artist ?? ""));
  }

  async getPublicArtistGalleryRows(artists: readonly string[]): Promise<PublicGalleryPageRow[]> {
    if (artists.length === 0) return [];
    const result = await this.client.query(
      `SELECT ${losslessSelectList("replications", publicGalleryPageProjection.columns)}
       FROM "replications"
       WHERE "artist" COLLATE "C" = ANY($1::text[])
         AND ${PUBLISHABLE_REPLICATION_SQL}
         AND COALESCE("effect_slug", '') <> 'unspeakable-horrors'
       ORDER BY "_creationTime" ASC, "_id" COLLATE "C" ASC`,
      [artists],
    );
    return result.rows.map((row) => fromProjectedRow("replications", publicGalleryPageProjection.columns, row));
  }

  async getPublicTripReportsByContributor(profileKey: string, authorNames: readonly string[]): Promise<PublicTripReportContributorRow[]> {
    const result = await this.client.query(
      `SELECT ${losslessSelectList("tripReports", publicTripReportContributorColumns)} FROM "tripReports"
       WHERE upper(btrim("subject"->>'profile_key')) = $1
          OR ("attribution_review" IS NULL AND lower(btrim("subject"->>'name')) = ANY($2::text[]))
       ORDER BY "_creationTime" ASC, "_id" ASC`,
      [profileKey.trim().toUpperCase(), authorNames.map((name) => name.trim().toLowerCase()).filter(Boolean)],
    );
    return result.rows.map((row) => fromProjectedRow("tripReports", publicTripReportContributorColumns, row));
  }

  async getPublishedArticleIndex(): Promise<PublishedArticleIndexRow[]> {
    const result = await this.client.query(String.raw`
      WITH published AS (
        SELECT * FROM "effectIndexArticles"
        WHERE "status" IS DISTINCT FROM 'draft' AND "publication_status" = 'published'
          AND "kind" IS DISTINCT FROM 'blog'
      ), prose AS (
        SELECT p.*,
          btrim(regexp_replace(regexp_replace("body_raw", '\[[^\]]*\]', ' ', 'g'), '\s+', ' ', 'g')) AS reading_prose,
          CASE WHEN btrim(COALESCE("shortDescription", '')) <> '' THEN NULL ELSE
            btrim(regexp_replace(regexp_replace(
              regexp_replace("body_raw", '\[h[1-6]\][\s\S]*?\[/h[1-6]\]|^#{1,6}\s.*$', ' ', 'gn'),
              '\[[^\]]*\]', ' ', 'g'), '\s+', ' ', 'g'))
          END AS description_prose
        FROM published p
      )
      SELECT ${losslessSelectList("effectIndexArticles", publishedArticleIndexColumns)},
        left(description_prose, 256) AS description_source,
        CASE WHEN reading_prose = '' THEN NULL
          ELSE greatest(1, floor(array_length(string_to_array(reading_prose, ' '), 1) / 220.0 + 0.5))::integer END AS "readMinutes"
      FROM prose ORDER BY "_creationTime" ASC, "_id" ASC
    `);
    return result.rows.map((row) => ({
      ...fromProjectedRow("effectIndexArticles", publishedArticleIndexColumns, row),
      description_source: typeof row.description_source === "string" ? row.description_source : null,
      readMinutes: typeof row.readMinutes === "number" ? row.readMinutes : null,
    }));
  }

  async getPublishedBlogIndex(): Promise<PublishedBlogIndexRow[]> {
    const result = await this.client.query(String.raw`
      SELECT ${losslessSelectList("effectIndexArticles", publishedBlogIndexColumns)},
        CASE WHEN btrim(COALESCE("teaser", '')) <> '' THEN NULL ELSE left(
          btrim(regexp_replace(regexp_replace(regexp_replace(
            COALESCE((SELECT block FROM regexp_split_to_table("body_raw", '\n{2,}') WITH ORDINALITY AS b(block, position)
              WHERE block !~ '^\s*$' ORDER BY position LIMIT 1), ''),
            '\[([^\]]+)\]\([^)]*\)', '\1', 'g'), '[*_` + "`" + String.raw`#>]', '', 'g'), '\s+', ' ', 'g')),
          256
        ) END AS excerpt_source
      FROM "effectIndexArticles"
      WHERE "status" IS DISTINCT FROM 'draft' AND "publication_status" = 'published'
        AND "kind" = 'blog'
      ORDER BY "_creationTime" ASC, "_id" ASC
    `);
    return result.rows.map((row) => ({
      ...fromProjectedRow("effectIndexArticles", publishedBlogIndexColumns, row),
      excerpt_source: typeof row.excerpt_source === "string" ? row.excerpt_source : null,
    }));
  }

  async getPublicTripReportPreviewsBySubstanceNames(names: readonly string[]): Promise<PublicTripReportPreviewRow[]> {
    if (names.length === 0) return [];
    const lowerNames = new Set(names.map((name) => name.toLowerCase()));
    const result = await this.client.query(
      `WITH state AS MATERIALIZED (
         SELECT count(*) = 1 AND COALESCE(bool_and("version" = 1 AND "ready"), false) AS ready
         FROM (SELECT "version", "ready" FROM "publicReadIndexState" WHERE "name" = $1 ORDER BY "_creationTime" ASC LIMIT 2) candidates
       )
       SELECT true AS "indexReady", r."_id", r."_creationTime", r."slug", r."title", r."featured", r."subject", r."substances", r."attribution_review"
       FROM "tripReports" r
       WHERE (SELECT ready FROM state) AND EXISTS (SELECT 1 FROM "tripReportSubstances" s WHERE s."report_id" = r."_id" AND s."name_lower" = ANY($2::text[]))
       UNION ALL
       SELECT false AS "indexReady", "_id", "_creationTime", "slug", "title", "featured", "subject", "substances", "attribution_review"
       FROM "tripReports"
       WHERE NOT (SELECT ready FROM state)
       ORDER BY "_creationTime" ASC, "_id" ASC`,
      ["tripReports", [...lowerNames]],
    );
    const rows: PublicTripReportPreviewRow[] = [];
    for (const { indexReady, ...row } of result.rows as Array<PublicTripReportPreviewRow & { indexReady: boolean }>) {
      if (indexReady || row.substances.some((substance) => lowerNames.has(substance.name.toLowerCase()))) rows.push(row);
    }
    return rows;
  }
}
