import { decodeDocumentValue, encodeDocumentValue, losslessSelectList } from "../documentCodec";
import type { Doc } from "./dataModel";
import { fromProjectedRow, fromTableRow, quote, type SqlExecutor, type StoredRow } from "./dbRows";
import { projectedSelectList } from "./dbQuery";
import {
  aboutAggregateSubstanceColumns,
  editorialReviewStatusExpression,
  publicSubstanceArticleProjection,
  publicSubstanceCoverageColumns,
  publicSubstanceCoverageProjection,
  publicSubstanceEffectMembershipColumns,
  publicSubstanceLibraryInputColumns,
  publicSubstanceLibraryInputNarrowedColumns,
  publicSubstanceLookupColumns,
  publicSubstanceMechanismColumns,
  publicSubstancePreviewColumns,
  publicSubstanceSlugCandidateColumns,
  publicSubstanceSlugColumns,
  publicSubstanceTaxonomyColumns,
  type AboutAggregateSubstanceRow,
  type PublicSubstanceCoverageRow,
  type PublicSubstanceEffectMembershipRow,
  type PublicSubstanceLibraryInputRow,
  type PublicSubstanceLookupRow,
  type PublicSubstanceMechanismRow,
  type PublicSubstancePage,
  type PublicSubstancePreviewOffsetPage,
  type PublicSubstancePreviewRow,
  type PublicSubstanceSlugCandidateRow,
  type PublicSubstanceSlugRow,
  type PublicSubstanceTaxonomyRow,
  type SubstanceProjectionReads,
} from "./projectionReads";

export function buildStemLikePredicates(
  expression: string,
  stems: readonly string[] | undefined,
  params: unknown[],
): string[] {
  if (!stems || stems.length === 0) return [];
  return stems.map((stem) => {
    params.push(`%${stem.replace(/[\\%_]/g, "\\$&")}%`);
    return `${expression} ILIKE $${params.length} ESCAPE '\\'`;
  });
}

const publicSubstanceLibraryInputDecodedColumns = [
  ...publicSubstanceLibraryInputColumns,
  ...publicSubstanceLibraryInputNarrowedColumns,
] as const;

export class SubstanceProjectionReader implements SubstanceProjectionReads {
  constructor(protected readonly client: SqlExecutor) {}

  async getAboutAggregateSubstanceRows(): Promise<AboutAggregateSubstanceRow[]> {
    const result = await this.client.query(
      `SELECT ${losslessSelectList("substanceIndex", aboutAggregateSubstanceColumns)}
       FROM "substanceIndex"
       ORDER BY "_creationTime" ASC, "_id" COLLATE "C" ASC`,
    );
    return result.rows.map((row) => fromProjectedRow("substanceIndex", aboutAggregateSubstanceColumns, row));
  }

  async getPublicSubstanceMechanismRows(): Promise<PublicSubstanceMechanismRow[]> {
    const result = await this.client.query(
      `SELECT ${losslessSelectList("substanceIndex", publicSubstanceMechanismColumns)}
       FROM "substanceIndex"
       ORDER BY "_creationTime" ASC, "_id" COLLATE "C" ASC`,
    );
    return result.rows.map((row) => fromProjectedRow("substanceIndex", publicSubstanceMechanismColumns, row));
  }

  async getPublicSubstanceTaxonomyRows(): Promise<PublicSubstanceTaxonomyRow[]> {
    const result = await this.client.query(
      `SELECT ${losslessSelectList("substanceIndex", publicSubstanceTaxonomyColumns)}
       FROM "substanceIndex"
       ORDER BY "_creationTime" ASC, "_id" COLLATE "C" ASC`,
    );
    return result.rows.map((row) => fromProjectedRow("substanceIndex", publicSubstanceTaxonomyColumns, row));
  }

  async getPublicSubstancePreviewsOffsetPage(
    offset: number,
    limit: number,
  ): Promise<PublicSubstancePreviewOffsetPage> {
    const safeOffset = Number.isFinite(offset) ? Math.max(0, Math.floor(offset)) : 0;
    const safeLimit = Number.isFinite(limit) ? Math.min(Math.max(Math.floor(limit), 1), 100) : 25;
    const result = await this.client.query(
      `WITH total AS (SELECT count(*)::int AS "total" FROM "substanceIndex"),
       page AS (
         SELECT ${publicSubstancePreviewColumns.map(quote).join(", ")},
                row_number() OVER ()::int AS "_rn"
         FROM (
           SELECT ${losslessSelectList("substanceIndex", publicSubstancePreviewColumns)}
           FROM "substanceIndex"
           ORDER BY
             CASE COALESCE(to_jsonb("priority") #>> '{}', 'normal')
               WHEN 'high' THEN 0
               WHEN 'low' THEN 2
               WHEN 'hide_for_now' THEN 2
               ELSE 1
             END ASC,
             "title" COLLATE "und-x-icu" ASC,
             "_creationTime" ASC,
             "_id" ASC
           LIMIT $1 OFFSET $2
         ) ordered
       )
       SELECT t."total", p."_rn", ${publicSubstancePreviewColumns.map((col) => `p.${quote(col)}`).join(", ")}
       FROM total t
       LEFT JOIN page p ON true
       ORDER BY p."_rn" ASC`,
      [safeLimit, safeOffset],
    );
    const total = Number(result.rows[0]?.total ?? 0);
    const rows = result.rows
      .filter((row) => row._rn != null)
      .map((row) => fromProjectedRow("substanceIndex", publicSubstancePreviewColumns, row));
    return { rows, total };
  }

  async getPublicGlossaryUsageSubstanceRows(stems?: readonly string[]): Promise<Doc<"substanceIndex">[]> {
    const params: unknown[] = [];
    const predicates = buildStemLikePredicates(
      `concat_ws(' ', "title", "summary", "dosage"::text, "duration"::text, "subjective_effects"::text, "comparisons"::text, "reagent_testing"::text, "pharmacology"::text, "interactions"::text, "tolerance"::text, "harm_potential"::text, "history_culture"::text, "legality"::text)`,
      stems,
      params,
    );
    const where = predicates.length > 0 ? `WHERE ${predicates.join(" AND ")}` : "";
    const result = await this.client.query(
      `SELECT ${projectedSelectList("substanceIndex", publicSubstanceArticleProjection)}
       FROM "substanceIndex" ${where}
       ORDER BY "_creationTime" ASC, "_id" COLLATE "C" ASC`,
      params,
    );
    return result.rows.map((row) => fromTableRow("substanceIndex", row));
  }

  async getPublicAboutPreviewRows(limit: number): Promise<Doc<"substanceIndex">[]> {
    const bounded = Math.min(Math.max(Math.floor(limit), 1), 12);
    const result = await this.client.query(
      `SELECT ${projectedSelectList("substanceIndex", publicSubstanceArticleProjection)}
       FROM "substanceIndex"
       WHERE COALESCE(to_jsonb("priority") #>> '{}', 'normal') NOT IN ('low', 'hide_for_now')
       ORDER BY "_creationTime" ASC, "_id" COLLATE "C" ASC
       LIMIT $1`,
      [bounded],
    );
    return result.rows.map((row) => fromTableRow("substanceIndex", row));
  }

  async getPublicSubstanceLookupPage(cursor: string | undefined, limit: number): Promise<PublicSubstancePage<PublicSubstanceLookupRow>> {
    const after = cursor ? (decodeDocumentValue(JSON.parse(cursor)) as { _creationTime: number; _id: string }) : null;
    const params: unknown[] = [];
    const where = after
      ? (params.push(after._creationTime, after._id), 'WHERE ("_creationTime", "_id") > ($1, $2)')
      : "";
    params.push(limit + 1);
    const result = await this.client.query(
      `SELECT "_id", "_creationTime", ${publicSubstanceLookupColumns.map(quote).join(", ")} FROM "substanceIndex" ${where} ORDER BY "_creationTime" ASC, "_id" ASC LIMIT $${params.length}`,
      params,
    );
    const page = (result.rows as StoredRow<"substanceIndex", "_id" | "_creationTime" | keyof PublicSubstanceLookupRow>[]).slice(0, limit);
    const last = page[page.length - 1];
    return {
      rows: page.map((row) => ({ title: row.title, slug: row.slug ?? undefined, priority: row.priority })),
      cursor: last
        ? JSON.stringify(encodeDocumentValue({ _creationTime: last._creationTime, _id: last._id }))
        : (cursor ?? ""),
      isDone: result.rows.length <= limit,
    };
  }

  async getPublicSubstancePreviewsPage(cursor: string | undefined, limit: number): Promise<PublicSubstancePage<PublicSubstancePreviewRow>> {
    const after = cursor ? (decodeDocumentValue(JSON.parse(cursor)) as { _creationTime: number; _id: string }) : null;
    const params: unknown[] = [];
    const where = after
      ? (params.push(after._creationTime, after._id), 'WHERE ("_creationTime", "_id") > ($1, $2)')
      : "";
    params.push(limit + 1);
    const result = await this.client.query(
      `SELECT "_id", "_creationTime", ${publicSubstancePreviewColumns.map(quote).join(", ")} FROM "substanceIndex" ${where} ORDER BY "_creationTime" ASC, "_id" ASC LIMIT $${params.length}`,
      params,
    );
    const page = (result.rows as StoredRow<"substanceIndex", "_id" | "_creationTime" | keyof PublicSubstancePreviewRow>[]).slice(0, limit);
    const last = page[page.length - 1];
    return {
      rows: page.map((row) => ({
        title: row.title,
        slug: row.slug ?? undefined,
        summary: row.summary,
        priority: row.priority,
        index_categories: row.index_categories,
      })),
      cursor: last
        ? JSON.stringify(encodeDocumentValue({ _creationTime: last._creationTime, _id: last._id }))
        : (cursor ?? ""),
      isDone: result.rows.length <= limit,
    };
  }

  async getPublicSubstanceEffectMembershipPage(
    cursor: string | undefined,
    limit: number,
  ): Promise<PublicSubstancePage<PublicSubstanceEffectMembershipRow>> {
    const decoded = cursor ? (decodeDocumentValue(JSON.parse(cursor)) as { _creationTime?: number; _id?: string }) : null;
    const after = decoded?._creationTime != null && decoded._id != null ? decoded : null;
    const params: unknown[] = [];
    const where = after
      ? (params.push(after._creationTime, after._id), 'WHERE ("_creationTime", "_id" COLLATE "C") > ($1, $2::text COLLATE "C")')
      : "";
    params.push(limit + 1);
    const result = await this.client.query(
      `SELECT ${losslessSelectList("substanceIndex", publicSubstanceEffectMembershipColumns)} FROM "substanceIndex" ${where} ORDER BY "_creationTime" ASC, "_id" COLLATE "C" ASC LIMIT $${params.length}`,
      params,
    );
    const page = result.rows.slice(0, limit);
    const last = page[page.length - 1];
    return {
      rows: page.map((row) => fromProjectedRow("substanceIndex", publicSubstanceEffectMembershipColumns, row)),
      cursor: last
        ? JSON.stringify(encodeDocumentValue({ _creationTime: last._creationTime, _id: last._id }))
        : (cursor || "{}"),
      isDone: result.rows.length <= limit,
    };
  }

  // The library and search never use these six columns, which are most of the
  // row, so they are sent empty.
  async getPublicSubstanceLibraryInputPage(
    cursor: string | undefined,
    limit: number,
  ): Promise<PublicSubstancePage<PublicSubstanceLibraryInputRow>> {
    let after: { _creationTime: number; _id: string } | undefined;
    if (cursor) {
      try {
        const decoded = decodeDocumentValue(JSON.parse(cursor));
        if (!decoded || typeof decoded !== "object" || Array.isArray(decoded) ||
            !("_id" in decoded) || typeof decoded._id !== "string" || !/^[a-z0-9]{32}$/.test(decoded._id) ||
            !("_creationTime" in decoded) || typeof decoded._creationTime !== "number" || !Number.isFinite(decoded._creationTime)) {
          throw new Error("Invalid pagination cursor");
        }
        after = { _creationTime: decoded._creationTime, _id: decoded._id };
      } catch { throw new Error("Invalid pagination cursor"); }
    }
    const params: unknown[] = [];
    const where = after
      ? (params.push(after._creationTime, after._id), 'WHERE ("_creationTime", "_id" COLLATE "C") > ($1::double precision, $2::text COLLATE "C")')
      : "";
    params.push(limit + 1);
    const result = await this.client.query(
      `SELECT ${losslessSelectList("substanceIndex", publicSubstanceLibraryInputColumns)},
       (CASE WHEN jsonb_typeof("harm_potential") = 'object'
         THEN jsonb_build_object('addiction_liability', "harm_potential"->'addiction_liability')
         ELSE "harm_potential" END)::text AS "harm_potential",
       (${editorialReviewStatusExpression})::text AS "editorial_review",
       '[]'::text AS "references",
       '{"routes":[]}'::text AS "dosage",
       '{"routes":[]}'::text AS "duration",
       '{}'::text AS "tolerance",
       '[]'::text AS "source_citations",
       '[]'::text AS "citations"
       FROM "substanceIndex" ${where}
       ORDER BY "_creationTime" ASC, "_id" COLLATE "C" ASC LIMIT $${params.length}`,
      params,
    );
    const page = result.rows.slice(0, limit)
      .map((row) => fromProjectedRow("substanceIndex", publicSubstanceLibraryInputDecodedColumns, row));
    const last = page[page.length - 1] ?? after;
    return {
      rows: page,
      cursor: JSON.stringify(encodeDocumentValue(last
        ? { _creationTime: last._creationTime, _id: last._id }
        : {})),
      isDone: result.rows.length <= limit,
    };
  }

  async getPublicSubstanceSlugsPage(cursor: string | undefined, limit: number): Promise<PublicSubstancePage<PublicSubstanceSlugRow>> {
    const columns = publicSubstanceSlugColumns.map(quote).join(", ");
    const unstored = cursor
      ? []
      : (await this.client.query(
          `SELECT ${columns} FROM "substanceIndex" WHERE "slug" IS NULL ORDER BY "_creationTime" ASC, "_id" ASC`,
        )).rows;
    const params: unknown[] = [];
    const where = cursor ? (params.push(cursor), 'WHERE "slug" > $1') : 'WHERE "slug" IS NOT NULL';
    params.push(limit + 1);
    const stored = await this.client.query(
      `SELECT ${columns} FROM "substanceIndex" ${where} ORDER BY "slug" ASC, "_creationTime" ASC, "_id" ASC LIMIT $${params.length}`,
      params,
    );
    const storedPage = stored.rows.slice(0, limit);
    return {
      rows: ([...unstored, ...storedPage] as StoredRow<"substanceIndex", keyof PublicSubstanceSlugRow>[]).map((row) => ({
        title: row.title,
        slug: row.slug ?? undefined,
      })),
      cursor: stored.rows.length <= limit ? "" : storedPage[storedPage.length - 1]?.slug as string,
      isDone: stored.rows.length <= limit,
    };
  }

  async getPublicSubstanceSlugsByCandidates(candidates: readonly string[]): Promise<PublicSubstanceSlugCandidateRow[]> {
    if (candidates.length === 0) return [];
    const result = await this.client.query(
      `SELECT ${losslessSelectList("substanceIndex", publicSubstanceSlugCandidateColumns)}
       FROM "substanceIndex"
       WHERE "slug" = ANY($1::text[]) OR "slug" IS NULL OR "slug" = ''
       ORDER BY "_creationTime" ASC, "_id" ASC`,
      [candidates],
    );
    return result.rows.map((row) => fromProjectedRow("substanceIndex", publicSubstanceSlugCandidateColumns, row));
  }

  async getPublicSubstanceCoveragePage(cursor: string | undefined, limit: number): Promise<PublicSubstancePage<PublicSubstanceCoverageRow>> {
    const after = cursor ? (decodeDocumentValue(JSON.parse(cursor)) as { _creationTime: number; _id: string }) : null;
    const params: unknown[] = [];
    const where = after
      ? (params.push(after._creationTime, after._id), 'WHERE ("_creationTime", "_id" COLLATE "C") > ($1, $2::text COLLATE "C")')
      : "";
    params.push(limit + 1);
    const result = await this.client.query(
      `SELECT ${projectedSelectList("substanceIndex", publicSubstanceCoverageProjection)} FROM "substanceIndex" ${where}
       ORDER BY "_creationTime" ASC, "_id" COLLATE "C" ASC LIMIT $${params.length}`,
      params,
    );
    const page = result.rows.slice(0, limit);
    const last = page[page.length - 1];
    return {
      rows: page.map((row) => fromProjectedRow("substanceIndex", publicSubstanceCoverageColumns, row)),
      cursor: last
        ? JSON.stringify(encodeDocumentValue({ _creationTime: last._creationTime, _id: last._id }))
        : (cursor ?? ""),
      isDone: result.rows.length <= limit,
    };
  }
}
