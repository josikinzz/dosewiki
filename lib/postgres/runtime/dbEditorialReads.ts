import { PUBLIC_GLOSSARY_RENDERING_SELECT, publicGlossaryRendering } from "../../translation/publicGlossaryRendering";
import { decodeDocumentValue, encodeDocumentValue, losslessSelectList } from "../documentCodec";
import type { CitationQueueSummary } from "../../../server/lib/citationQueueFilter";
import { articleReviewRevision } from "../../../server/lib/articleReviewRevision";
import { PublicProjectionReader } from "./dbPublicReads";
import { fromProjectedRow, fromRow, fromTableRow, quote, type Doc } from "./dbRows";
import {
  editorLibraryColumns,
  moleculeEditSourceColumns,
  moleculePickerColumns,
  moleculeSourceColumns,
  substanceGalleryCurationTargetColumns,
  type CitationEvidenceReviewRow,
  type EditorialProjectionReads,
  type EditorLibraryPage,
  type MoleculeEditSourceRow,
  type MoleculePickerPage,
  type MoleculeSourceRow,
  type ReplicationPlaylistSummaryRow,
  type ReviewRecommendationRow,
  type SubstanceGalleryCurationCandidatePage,
} from "./projectionReads";
import {
  readFeedbackQueueCounts,
  readFeedbackQueuePage,
  type FeedbackQueuePageOptions,
  type FeedbackQueueTable,
} from "./feedbackQueuePage";

export class EditorialProjectionReader extends PublicProjectionReader implements EditorialProjectionReads {
  async getStudioReplicationTotal(): Promise<number> {
    const result = await this.client.query(
      'SELECT count(*)::int AS "totalCount" FROM "replications"',
    );
    return Number(result.rows[0]?.totalCount ?? 0);
  }

  async getPublishedArticleRevisions(slugs?: readonly string[]): Promise<Array<{ slug: string; revision: string }>> {
    if (slugs?.length === 0) return [];
    const where = slugs ? 'WHERE "slug" COLLATE "C" = ANY($1::text[])' : "";
    const params = slugs ? [slugs] : [];
    const [articles, molecules] = await Promise.all([
      this.client.query(`SELECT ${losslessSelectList("substanceIndex")} FROM "substanceIndex" ${where}`, params),
      this.client.query(
        `SELECT ${losslessSelectList("moleculeOverrides", ["_id", "_creationTime", "slug", "molblock", "smiles", "boldBonds"])}
         FROM "moleculeOverrides" ${where}
         ORDER BY "_creationTime" ASC, "_id" COLLATE "C" ASC`,
        params,
      ),
    ]);
    const chemistry = new Map<string, Doc>();
    for (const row of molecules.rows) {
      const molecule = fromRow("moleculeOverrides", row);
      if (typeof molecule.slug === "string" && !chemistry.has(molecule.slug)) chemistry.set(molecule.slug, molecule);
    }
    return articles.rows.flatMap((row) => {
      const article = fromRow("substanceIndex", row);
      return typeof article.slug === "string"
        ? [{ slug: article.slug, revision: articleReviewRevision(article, chemistry.get(article.slug)) }]
        : [];
    });
  }

  async getReviewRecommendationRows(): Promise<ReviewRecommendationRow[]> {
    const result = await this.client.query(
      `SELECT "slug", "title",
              "editorial_review"->>'status' AS "status",
              "editorial_review"->>'reviewed_revision' AS "reviewedRevision",
              "editorial_review"->'recommendation' AS "recommendation"
       FROM "substanceIndex"
       WHERE jsonb_typeof("editorial_review"->'recommendation') = 'object'
       ORDER BY "slug" COLLATE "C"`,
    );
    return result.rows.flatMap((row) =>
      typeof row.slug === "string"
        ? [{
            slug: row.slug,
            title: typeof row.title === "string" ? row.title : row.slug,
            status: typeof row.status === "string" ? row.status : null,
            reviewedRevision: typeof row.reviewedRevision === "string" ? row.reviewedRevision : null,
            recommendation: row.recommendation,
          }]
        : [],
    );
  }

  async getEditorLibraryPage(args: { numItems: number; cursor: string | null }): Promise<EditorLibraryPage> {
    const after = args.cursor
      ? decodeDocumentValue(JSON.parse(args.cursor)) as { _creationTime: number; _id: string }
      : null;
    const limit = Math.min(Math.max(Math.floor(args.numItems), 1), 200);
    const params: unknown[] = [];
    const continuation = after
      ? (params.push(after._creationTime, after._id), 'WHERE (s."_creationTime", s."_id" COLLATE "C") > ($1, $2::text COLLATE "C")')
      : "";
    params.push(limit + 1);
    const result = await this.client.query(
      `SELECT ${losslessSelectList("substanceIndex", editorLibraryColumns)}, (
        CASE WHEN jsonb_typeof(s."references") = 'array' THEN jsonb_array_length(s."references") ELSE 0 END
        + CASE WHEN jsonb_typeof(s."source_citations") = 'array' THEN jsonb_array_length(s."source_citations") ELSE 0 END
        + CASE WHEN jsonb_typeof(s."citations") = 'array' THEN jsonb_array_length(s."citations") ELSE 0 END
      )::int AS "referenceCount"
       FROM "substanceIndex" s ${continuation}
       ORDER BY s."_creationTime" ASC, s."_id" COLLATE "C" ASC
       LIMIT $${params.length}`,
      params,
    );
    const rows = result.rows.slice(0, limit);
    const last = rows[rows.length - 1];
    return {
      page: rows.map((row) => ({
        article: fromTableRow("substanceIndex", row),
        referenceCount: Number(row.referenceCount),
      })),
      continueCursor: last
        ? JSON.stringify(encodeDocumentValue({ _creationTime: last._creationTime, _id: last._id }))
        : (args.cursor ?? ""),
      isDone: result.rows.length <= limit,
    };
  }

  async getSubstanceGalleryCurationCandidatesPage(args: {
    numItems: number;
    cursor: string | null;
  }): Promise<SubstanceGalleryCurationCandidatePage> {
    let after: { _creationTime: number; _id: string } | undefined;
    if (args.cursor) {
      try {
        const decoded = decodeDocumentValue(JSON.parse(args.cursor));
        if (
          !decoded || typeof decoded !== "object" || Array.isArray(decoded) ||
          !("_id" in decoded) || typeof decoded._id !== "string" || !/^[a-z0-9]{32}$/.test(decoded._id) ||
          !("_creationTime" in decoded) || typeof decoded._creationTime !== "number" || !Number.isFinite(decoded._creationTime)
        ) {
          throw new Error("Invalid pagination cursor");
        }
        after = { _creationTime: decoded._creationTime, _id: decoded._id };
      } catch {
        throw new Error("Invalid pagination cursor");
      }
    }
    const limit = Math.min(Math.max(Math.floor(args.numItems), 1), 100);
    const params: unknown[] = [];
    const continuation = after
      ? (params.push(after._creationTime, after._id), 'WHERE (s."_creationTime", s."_id" COLLATE "C") > ($1::double precision, $2::text COLLATE "C")')
      : "";
    params.push(limit + 1);
    const result = await this.client.query(
      `SELECT ${losslessSelectList("substanceIndex", substanceGalleryCurationTargetColumns)},
              COALESCE(gallery."curated", FALSE) AS "curated",
              COALESCE(gallery."curated_count", 0)::int AS "curated_count",
              COALESCE(gallery."removed_count", 0)::int AS "removed_count"
       FROM "substanceIndex" s
       LEFT JOIN LATERAL (
         SELECT TRUE AS "curated",
                COALESCE(
                  CASE WHEN jsonb_typeof(g."curated_slugs") = 'array'
                    THEN jsonb_array_length(g."curated_slugs")
                    ELSE 0 END,
                  0
                )::int AS "curated_count",
                COALESCE(
                  CASE WHEN jsonb_typeof(g."removed_slugs") = 'array'
                    THEN jsonb_array_length(g."removed_slugs")
                    ELSE 0 END,
                  0
                )::int AS "removed_count"
         FROM "substanceGalleries" g
         WHERE s."slug" IS NOT NULL
           AND g."substance_slug" COLLATE "C" = s."slug" COLLATE "C"
         ORDER BY g."_creationTime" ASC, g."_id" COLLATE "C" ASC
         LIMIT 1
       ) gallery ON true
       ${continuation}
       ORDER BY s."_creationTime" ASC, s."_id" COLLATE "C" ASC
       LIMIT $${params.length}`,
      params,
    );
    const page = result.rows.slice(0, limit).map((row) => ({
      article: fromProjectedRow("substanceIndex", substanceGalleryCurationTargetColumns, row),
      curated: row.curated === true,
      curated_count: Number(row.curated_count ?? 0),
      removed_count: Number(row.removed_count ?? 0),
    }));
    const last = page[page.length - 1]?.article ?? after;
    return {
      page,
      continueCursor: JSON.stringify(
        encodeDocumentValue(last ? { _creationTime: last._creationTime, _id: last._id } : {}),
      ),
      isDone: result.rows.length <= limit,
    };
  }

  async getMoleculePickerPage(args: { numItems: number; cursor: string | null }): Promise<MoleculePickerPage> {
    const after = args.cursor
      ? decodeDocumentValue(JSON.parse(args.cursor)) as { _creationTime: number; _id: string }
      : null;
    const limit = Math.min(Math.max(Math.floor(args.numItems), 1), 200);
    const params: unknown[] = [];
    const continuation = after
      ? (params.push(after._creationTime, after._id), 'WHERE (s."_creationTime", s."_id" COLLATE "C") > ($1, $2::text COLLATE "C")')
      : "";
    params.push(limit + 1);
    const result = await this.client.query(
      `SELECT ${losslessSelectList("substanceIndex", moleculePickerColumns)}, EXISTS (
         SELECT 1 FROM "moleculeOverrides" m
         WHERE m."slug" COLLATE "C" = s."slug" COLLATE "C"
       ) AS "hasOverride"
       FROM "substanceIndex" s ${continuation}
       ORDER BY s."_creationTime" ASC, s."_id" COLLATE "C" ASC
       LIMIT $${params.length}`,
      params,
    );
    const rows = result.rows.slice(0, limit);
    const last = rows[rows.length - 1];
    return {
      page: rows.map((row) => ({
        article: fromProjectedRow("substanceIndex", moleculePickerColumns, row),
        hasOverride: row.hasOverride === true,
      })),
      continueCursor: last
        ? JSON.stringify(encodeDocumentValue({ _creationTime: last._creationTime, _id: last._id }))
        : (args.cursor ?? ""),
      isDone: result.rows.length <= limit,
    };
  }

  async getMoleculeSourceBySlug(slug: string): Promise<MoleculeSourceRow | null> {
    const result = await this.client.query(
      `SELECT ${losslessSelectList("substanceIndex", moleculeSourceColumns)}
       FROM "substanceIndex"
       WHERE "slug" COLLATE "C" = $1::text COLLATE "C"
       ORDER BY "_creationTime" ASC, "_id" COLLATE "C" ASC
       LIMIT 2`,
      [slug],
    );
    if (result.rows.length !== 1) return null;
    return fromProjectedRow("substanceIndex", moleculeSourceColumns, result.rows[0]);
  }

  async getMoleculeEditSourceBySlug(slug: string): Promise<MoleculeEditSourceRow | null> {
    const result = await this.client.query(
      `SELECT ${losslessSelectList("moleculeOverrides", moleculeEditSourceColumns)}
       FROM "moleculeOverrides"
       WHERE "slug" COLLATE "C" = $1::text COLLATE "C"
       ORDER BY "_creationTime" ASC, "_id" COLLATE "C" ASC
       LIMIT 2`,
      [slug],
    );
    if (result.rows.length !== 1) return null;
    return fromProjectedRow("moleculeOverrides", moleculeEditSourceColumns, result.rows[0]);
  }

  async getGlossaryRendering(locale: string, term: string) {
    const result = await this.client.query(
      `${PUBLIC_GLOSSARY_RENDERING_SELECT} WHERE g."locale" = $1 AND g."term" = $2`, [locale, term],
    );
    const row = result.rows[0];
    return row ? publicGlossaryRendering(row) : null;
  }

  async isKnownGlossaryTerm(term: string) {
    const result = await this.client.query(
      `SELECT 1 FROM "translationGlossaryTerms" WHERE "term" = $1
       UNION ALL SELECT 1 FROM "translationGlossary" WHERE "term" = $1 LIMIT 1`, [term],
    );
    return result.rows.length > 0;
  }

  async getGlossaryReactionTotals(locale: string) {
    const result = await this.client.query(
      `SELECT "term", "target", "version", count(*) FILTER (WHERE "choice" = 'right')::int AS "right", count(*) FILTER (WHERE "choice" = 'improve')::int AS "improve"
       FROM (SELECT DISTINCT ON ("term", "version", "visitor") "term", "target", "version", "choice"
         FROM "glossaryReactionEvents" WHERE "locale" = $1
         ORDER BY "term", "version", "visitor", "created_at" DESC) latest
       GROUP BY "term", "target", "version" ORDER BY "term", "version"`, [locale],
    );
    return result.rows as Array<{ term: string; target: string; version: string; right: number; improve: number }>;
  }

  async getFeedbackQueuePage(table: FeedbackQueueTable, options: FeedbackQueuePageOptions) {
    return readFeedbackQueuePage(this.client, table, options);
  }

  async getFeedbackQueueCounts(table: FeedbackQueueTable, search: string | undefined) {
    return readFeedbackQueueCounts(this.client, table, search);
  }

  async getFeedbackCountByStatuses(table: FeedbackQueueTable, statuses: readonly string[]): Promise<number> {
    if (statuses.length === 0) return 0;
    const result = await this.client.query(
      `SELECT count(*)::text AS "count" FROM ${quote(table)} WHERE (to_jsonb("status") #>> '{}') = ANY($1::text[])`,
      [statuses],
    );
    return Number(result.rows[0]?.count ?? 0);
  }

  async getSubmittedProposalCount(proposedBy?: string): Promise<number> {
    const result = await this.client.query(
      `SELECT count(*)::int AS "count" FROM "changeProposals"
       WHERE "status" COLLATE "C" = 'submitted'${proposedBy === undefined ? "" : ' AND "proposedBy" COLLATE "C" = $1'}`,
      proposedBy === undefined ? [] : [proposedBy],
    );
    return Number(result.rows[0].count);
  }

  async getCitationEvidenceReviewRows(slug: string): Promise<CitationEvidenceReviewRow[]> {
    const fields = [
      "_id", "_creationTime", "slug", "section", "claimKey", "claimText", "fieldPath",
      "referenceIds", "status", "statusReason", "severity", "confidence",
      "supportingSnippet", "supportRationale", "supports", "diagnostics", "updatedAt",
    ] as const;
    const result = await this.client.query(
      `SELECT ${losslessSelectList("citationEvidence", fields)}
       FROM "citationEvidence"
       WHERE "slug" = $1
       ORDER BY "section" COLLATE "C" ASC, "claimKey" COLLATE "C" ASC, "_creationTime" ASC`,
      [slug],
    );
    return result.rows.map((row) => {
      const decoded = fromRow("citationEvidence", row);
      return Object.fromEntries(
        fields
          .filter((field) => field !== "_id" && field !== "_creationTime")
          .filter((field) => decoded[field] !== undefined)
          .map((field) => [field, decoded[field]]),
      );
    });
  }

  async getOpenCitationArticleCount(): Promise<number> {
    const result = await this.client.query(
      `SELECT count(*)::int AS "count" FROM (
         SELECT DISTINCT "slug" FROM "citationEvidence" WHERE "status" IS DISTINCT FROM 'approved'
       ) open_articles`,
    );
    return Number(result.rows[0].count);
  }

  async getCitationQueueSummaries(): Promise<CitationQueueSummary[]> {
    const result = await this.client.query(
      `WITH ordered AS (
         SELECT e."_id", e."_creationTime", e.slug, e."articleId", e.section,
                e.status, e.severity, e.diagnostics, e."updatedAt",
                floor((row_number() OVER (
                  ORDER BY e."_creationTime" ASC, e."_id" COLLATE "C" ASC
                ) - 1) / 1000)::bigint AS page_number
         FROM "citationEvidence" e
       ),
       page_first AS (
         SELECT DISTINCT ON (slug COLLATE "C", page_number)
                slug, page_number, to_jsonb("articleId") #>> '{}' AS article_id
         FROM ordered
         ORDER BY slug COLLATE "C" ASC, page_number ASC, "_creationTime" ASC, "_id" COLLATE "C" ASC
       ),
       selected_article AS (
         SELECT DISTINCT ON (slug COLLATE "C") slug, article_id
         FROM page_first
         WHERE article_id IS NOT NULL
         ORDER BY slug COLLATE "C" ASC, page_number ASC
       )
       SELECT e.slug,
              a.article_id,
              count(*)::text AS total_rows,
              count(*) FILTER (WHERE to_jsonb(e.status) #>> '{}' = 'supported')::text AS supported_count,
              count(*) FILTER (WHERE to_jsonb(e.status) #>> '{}' = 'needs_source')::text AS needs_source_count,
              count(*) FILTER (WHERE to_jsonb(e.status) #>> '{}' = 'needs_review')::text AS needs_review_count,
              count(*) FILTER (WHERE to_jsonb(e.status) #>> '{}' = 'approved')::text AS approved_count,
              count(*) FILTER (WHERE to_jsonb(e.status) #>> '{}' = 'rejected')::text AS rejected_count,
              count(*) FILTER (WHERE to_jsonb(e.severity) #>> '{}' = 'blocking')::text AS blocking_count,
              count(*) FILTER (WHERE to_jsonb(e.severity) #>> '{}' = 'blocking' AND to_jsonb(e.status) #>> '{}' = 'needs_source')::text AS blocking_needs_source_count,
              count(*) FILTER (WHERE to_jsonb(e.severity) #>> '{}' = 'blocking' AND to_jsonb(e.status) #>> '{}' = 'needs_review')::text AS blocking_needs_review_count,
              count(*) FILTER (WHERE to_jsonb(e.severity) #>> '{}' = 'blocking' AND to_jsonb(e.status) #>> '{}' = 'supported')::text AS blocking_supported_count,
              count(*) FILTER (WHERE to_jsonb(e.severity) #>> '{}' = 'blocking' AND to_jsonb(e.status) #>> '{}' = 'rejected')::text AS blocking_rejected_count,
              coalesce(sum((
                SELECT count(*) FROM jsonb_array_elements(
                  CASE WHEN jsonb_typeof(e.diagnostics) = 'array' THEN e.diagnostics ELSE '[]'::jsonb END
                ) diagnostic WHERE diagnostic ->> 'severity' = 'error'
              )), 0)::text AS diagnostic_error_count,
              coalesce(sum((
                SELECT count(*) FROM jsonb_array_elements(
                  CASE WHEN jsonb_typeof(e.diagnostics) = 'array' THEN e.diagnostics ELSE '[]'::jsonb END
                ) diagnostic WHERE diagnostic ->> 'severity' IS DISTINCT FROM 'error'
              )), 0)::text AS diagnostic_warning_count,
              array_agg(DISTINCT e.section) AS section_ids,
              max(e."updatedAt") AS updated_at
       FROM ordered e
       LEFT JOIN selected_article a ON a.slug = e.slug
       GROUP BY e.slug, a.article_id`,
    );
    const count = (value: unknown) => Number(value ?? 0);
    return result.rows.map((row) => ({
      slug: row.slug as string,
      articleId: row.article_id == null ? null : Number(row.article_id),
      totalRows: count(row.total_rows),
      supportedCount: count(row.supported_count),
      needsSourceCount: count(row.needs_source_count),
      needsReviewCount: count(row.needs_review_count),
      approvedCount: count(row.approved_count),
      rejectedCount: count(row.rejected_count),
      blockingCount: count(row.blocking_count),
      blockingNeedsSourceCount: count(row.blocking_needs_source_count),
      blockingNeedsReviewCount: count(row.blocking_needs_review_count),
      blockingSupportedCount: count(row.blocking_supported_count),
      blockingRejectedCount: count(row.blocking_rejected_count),
      diagnosticErrorCount: count(row.diagnostic_error_count),
      diagnosticWarningCount: count(row.diagnostic_warning_count),
      sectionIds: row.section_ids as string[],
      updatedAt: row.updated_at as string | null,
    }));
  }

  async getReplicationPlaylistSummaryRows(ownerEmail?: string): Promise<ReplicationPlaylistSummaryRow[]> {
    const params: unknown[] = [];
    const ownerFilter = ownerEmail === undefined
      ? ""
      : (params.push(ownerEmail), 'AND "owner_email" = $1');
    const result = await this.client.query(
      `SELECT "key", "title", jsonb_array_length("replication_slugs") AS "work_count",
              "updated_at", "updated_by", "owner_email"
       FROM "replicationPlaylists"
       WHERE coalesce("archived_at", '') = '' ${ownerFilter}`,
      params,
    );
    return result.rows as ReplicationPlaylistSummaryRow[];
  }
}
