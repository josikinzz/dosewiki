import type { SubstanceArticle } from "@/schema";
import { dosageDurationRouteKey } from "@/schema/substance/dosageDurationProjection";
import { applyEditableFieldWrite, parseEditableFieldPath, type EditableFieldValue, type EditableRangeValue } from "../../../../server/lib/articleFieldWrites";
import { ArticleFieldCommitError } from "./ArticleEditContext";

export function readEditableFieldValue(
  document: SubstanceArticle, path: string, preview?: SubstanceArticle,
): string | EditableRangeValue | null {
  const parts = parseEditableFieldPath(path);
  if (!parts) return null;
  let cursor: unknown = document;
  for (const segment of parts.segments) {
    if (typeof cursor !== "object" || cursor === null || Array.isArray(cursor)) return null;
    cursor = (cursor as Record<string, unknown>)[segment.key];
    if (segment.index === null) continue;
    if (!Array.isArray(cursor)) return null;
    if (preview && segment.key === "routes" && (parts.topLevelKey === "dosage" || parts.topLevelKey === "duration")) {
      // An applied section form can reorder the two route lists independently.
      const route = dosageDurationRouteKey(preview[parts.topLevelKey]?.routes?.[segment.index]?.route);
      const matches = cursor.filter((item) => route && dosageDurationRouteKey(item?.route) === route);
      if (matches.length !== 1) return null;
      cursor = matches[0];
    } else {
      cursor = cursor[segment.index];
    }
  }
  if (typeof cursor === "string") return cursor;
  if (typeof cursor !== "object" || cursor === null || Array.isArray(cursor)) return null;
  if (!("min" in cursor) || !("max" in cursor) || !("unit" in cursor)) return null;
  const { min, max, unit } = cursor;
  if (typeof unit !== "string") return null;
  const lower = typeof min === "number" ? min : null;
  const upper = typeof max === "number" ? max : null;
  if (lower === null && min !== null && min !== undefined) return null;
  if (upper === null && max !== null && max !== undefined) return null;
  return { min: lower, max: upper, unit };
}

// Use the same allowlist, expected-value check and detached section clone as
// an ordinary inline commit. Only the private preview can undo an addition.
export function resetPreviewField(
  article: SubstanceArticle, published: SubstanceArticle, path: string, expected: EditableFieldValue,
): SubstanceArticle {
  const before = readEditableFieldValue(published, path, article);
  const empty = typeof expected === "string" ? "" : { min: null, max: null, unit: "" };
  const result = applyEditableFieldWrite(article as unknown as Record<string, unknown>, path, before ?? empty, { expected });
  if (!result.ok) throw new ArticleFieldCommitError(result.reason, result.conflict ? "FIELD_CONFLICT" : null);
  if (before == null) {
    // The only inline-editable string lists are cross_tolerance and international.
    const parts = parseEditableFieldPath(path)!;
    const item = parts.segments[1];
    if (parts.segments.length === 2 && item.index !== null) {
      const list = (result.topLevelValue as Record<string, string[]>)[item.key];
      list.splice(item.index, 1);
    }
  }
  return { ...article, [result.topLevelKey]: result.topLevelValue };
}
