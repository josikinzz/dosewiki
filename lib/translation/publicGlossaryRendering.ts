import type { Rendering } from "../../src/features/language-glossary/languageGlossary";
import { reviewedBeforeHistorySql } from "./preHistoryGlossaryReview";

const LIVE = `g."status" = 'approved'`;
const PROVENANCE = `CASE
    WHEN NOT (${LIVE}) THEN 'machine_suggestion'
    WHEN r."approved"->>'target' = g."target" AND (
      SELECT h."after_state"->'approved'->>'target' = g."target" AND h."actor" = g."reviewed_by"
      FROM "translationReviewHistory" h
      WHERE h."locale" = g."locale" AND h."scope" = 'glossary' AND h."source_id" = g."term" AND h."action" = 'approve'
      ORDER BY h."revision" DESC LIMIT 1
    ) THEN 'human_review'
    WHEN ${reviewedBeforeHistorySql("g")} THEN 'human_review'
    ELSE 'legacy_unverified'
  END`;

export const PUBLIC_GLOSSARY_RENDERING_SELECT = `SELECT g."term",
  CASE WHEN ${LIVE} THEN g."kind" ELSE COALESCE(r."draft"->>'context', g."kind") END AS "kind",
  CASE WHEN ${LIVE} THEN g."target" ELSE COALESCE(r."draft"->>'target', g."target") END AS "target",
  CASE WHEN ${LIVE} THEN 'approved' WHEN r."draft"->>'target' IS NOT NULL THEN 'draft' ELSE g."status" END AS "status",
  ${PROVENANCE} AS "provenance",
  CASE WHEN ${LIVE} THEN g."variants" ELSE '[]'::jsonb END AS "variants",
  CASE WHEN ${LIVE} THEN g."usage_note" ELSE '' END AS "usage_note",
  CASE WHEN ${LIVE} THEN g."reference" ELSE '' END AS "reference",
  CASE WHEN ${LIVE} THEN g."label_only" ELSE false END AS "label_only",
  g."updated_at", COALESCE(r."revision", 0) AS "review_revision", g."locale"
  FROM "translationGlossary" g LEFT JOIN "translationReviewEntries" r
    ON r."locale" = g."locale" AND r."scope" = 'glossary' AND r."source_id" = g."term"`;

export const RANKED_GLOSSARY_RENDERINGS = `WITH visible AS (
  ${PUBLIC_GLOSSARY_RENDERING_SELECT} WHERE g."locale" = ANY($1::text[])
), contributors AS (
  SELECT v."locale", v."term",
    COUNT(DISTINCT NULLIF(lower(trim(COALESCE(h."actor", g."reviewed_by"))), ''))::int AS people
  FROM visible v
  JOIN "translationGlossary" g ON g."locale" = v."locale" AND g."term" = v."term"
  LEFT JOIN "translationReviewHistory" h ON h."locale" = v."locale" AND h."scope" = 'glossary'
    AND h."source_id" = v."term" AND h."action" = 'approve'
    AND h."after_state"->'approved'->>'target' = v."target"
  WHERE v."provenance" = 'human_review'
  GROUP BY GROUPING SETS ((v."locale", v."term"), (v."locale"))
)
SELECT v.*, COALESCE(t.people, 0) AS term_contributors, COALESCE(l.people, 0) AS language_contributors
FROM visible v
LEFT JOIN contributors t ON t."locale" = v."locale" AND t."term" = v."term"
LEFT JOIN contributors l ON l."locale" = v."locale" AND l."term" IS NULL
ORDER BY v."locale", v."term"`;

function publicVariants(value: unknown): string[] {
  const list = typeof value === "string" ? safeJson(value) : value;
  if (!Array.isArray(list)) return [];
  return [
    ...new Set(
      list
        .filter((item): item is string => typeof item === "string")
        .map((item) => item.trim())
        .filter(Boolean),
    ),
  ];
}

function safeJson(value: string): unknown {
  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
}

export function publicGlossaryRendering(
  row: Record<string, unknown>,
): Rendering {
  return {
    term: String(row.term),
    kind: String(row.kind),
    target: String(row.target),
    status: row.status as "draft" | "approved",
    provenance:
      row.provenance === "human_review" ||
      row.provenance === "legacy_unverified"
        ? row.provenance
        : "machine_suggestion",
    updated_at: Number(row.updated_at),
    review_revision: Number(row.review_revision ?? 0),
    variants: publicVariants(row.variants).filter(
      (variant) => variant !== String(row.target),
    ),
    usage_note: typeof row.usage_note === "string" ? row.usage_note.trim() : "",
    reference: typeof row.reference === "string" ? row.reference.trim() : "",
    label_only: row.label_only === true,
  };
}
