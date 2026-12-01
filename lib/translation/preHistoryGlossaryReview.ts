export const GLOSSARY_REVIEW_HISTORY_START = 1790294400000;

export const PRE_HISTORY_REVIEWED_KINDS: Readonly<Record<string, readonly string[]>> = {
  "zh-Hans": ["effect-name", "effect-category", "effect-subcategory", "replication"],
};

export function reviewedBeforeHistory(row: {
  locale: string;
  kind: string;
  status: string;
  reviewed_at: number | null;
  reviewed_by: string | null;
}): boolean {
  return (
    row.status === "approved" &&
    row.reviewed_by !== null &&
    row.reviewed_at !== null &&
    row.reviewed_at < GLOSSARY_REVIEW_HISTORY_START &&
    (PRE_HISTORY_REVIEWED_KINDS[row.locale]?.includes(row.kind) ?? false)
  );
}

const quoted = (value: string) => `'${value.replaceAll("'", "''")}'`;

export function reviewedBeforeHistorySql(alias: string): string {
  const scopes = Object.entries(PRE_HISTORY_REVIEWED_KINDS).map(
    ([locale, kinds]) => `(${alias}."locale" = ${quoted(locale)} AND ${alias}."kind" IN (${kinds.map(quoted).join(", ")}))`,
  );
  return `(${alias}."reviewed_by" IS NOT NULL AND ${alias}."reviewed_at" < ${GLOSSARY_REVIEW_HISTORY_START} AND (${scopes.join(" OR ") || "false"}))`;
}
