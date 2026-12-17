import { hasUnsafeReferenceMarkup } from "../../lib/citations/referenceIdentity.mjs";
import { referenceSchema, type Reference } from "../../src/schema/substance/shared";

export const PORTAL_MINTED_REFERENCE_SUPPORT_STATUS = "needs_review" as const;

export const REFERENCE_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/;

export const ARTICLE_REFERENCE_TITLE_MAX_LENGTH = 500;

export const ARTICLE_REFERENCE_URL_MAX_LENGTH = 2048;

export const ARTICLE_REFERENCE_MAX_AUTHORS = 100;

export const MAX_ARTICLE_REFERENCES = 1000;

export type ReferenceIntakeProblemKind = "shape" | "citationId" | "title" | "markup" | "url" | "size";

export type ReferenceIntakeProblem = { kind: ReferenceIntakeProblemKind; reason: string };

const UNSAFE_URL_SCHEME = /^\s*(?:javascript|vbscript|data|file):/i;

export function referenceIntakeProblems(reference: Reference): ReferenceIntakeProblem[] {
  const problems: ReferenceIntakeProblem[] = [];
  if (!REFERENCE_ID_PATTERN.test(reference.id)) {
    problems.push({ kind: "citationId", reason: "That source has no usable citation id." });
  }
  const title = reference.title.trim();
  if (title.length === 0) {
    problems.push({ kind: "title", reason: "A source needs a title." });
  }
  if (title.length > ARTICLE_REFERENCE_TITLE_MAX_LENGTH) {
    problems.push({
      kind: "size",
      reason: `A source title must be ${ARTICLE_REFERENCE_TITLE_MAX_LENGTH} characters or fewer.`,
    });
  }
  if (hasUnsafeReferenceMarkup(title) || hasUnsafeReferenceMarkup(reference.apaText)) {
    problems.push({
      kind: "markup",
      reason: "Source titles and citation text cannot contain raw MediaWiki or <ref> markup.",
    });
  }
  if ((reference.url?.length ?? 0) > ARTICLE_REFERENCE_URL_MAX_LENGTH) {
    problems.push({ kind: "size", reason: "That source URL is too long to store." });
  }
  if ([reference.url, reference.archiveUrl].some((url) => typeof url === "string" && UNSAFE_URL_SCHEME.test(url))) {
    problems.push({ kind: "url", reason: "A source link must be a web address, not a script or data URL." });
  }
  if (reference.authors.length > ARTICLE_REFERENCE_MAX_AUTHORS) {
    problems.push({ kind: "size", reason: `A source may list at most ${ARTICLE_REFERENCE_MAX_AUTHORS} authors.` });
  }
  return problems;
}

export function normalizeIncomingReference(
  raw: unknown,
  options: { tolerate?: readonly ReferenceIntakeProblemKind[] } = {},
):
  | { ok: true; reference: Reference; tolerated: ReferenceIntakeProblem[] }
  | { ok: false; reason: string; problems: ReferenceIntakeProblem[] } {
  const parsed = referenceSchema.safeParse(raw);
  if (!parsed.success) {
    const reason = "That source is not a valid reference entry.";
    return { ok: false, reason, problems: [{ kind: "shape", reason }] };
  }

  const reference = parsed.data;
  const tolerate = new Set(options.tolerate ?? []);
  const problems = referenceIntakeProblems(reference);
  const refused = problems.filter((problem) => !tolerate.has(problem.kind));
  if (refused.length > 0) return { ok: false, reason: refused[0].reason, problems: refused };
  const title = reference.title.trim();

  return {
    ok: true,
    reference: {
      ...reference,
      title,
      supportStatus: PORTAL_MINTED_REFERENCE_SUPPORT_STATUS,
      metadataProvenance: [{
        kind: "imported",
        source: "portal-reference-intake",
        fields: Object.entries(reference)
          .filter(([field, value]) => field !== "id" && field !== "metadataProvenance" && value != null && value !== "")
          .map(([field]) => field)
          .slice(0, 64),
      }],
    },
    tolerated: problems,
  };
}
