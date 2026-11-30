#!/usr/bin/env bun

import { writeFile } from "node:fs/promises";
import { parseArgs } from "node:util";

import type { TranslationGlossaryRow } from "../../lib/translation/glossary.ts";
import type { GlossaryDetails } from "../../lib/translation/glossaryDetails.ts";
import { glossaryLanguages } from "../../src/features/language-glossary/languageGlossary.ts";
import { resolvePostgresTarget } from "../lib/data-client.ts";
import { guardTarget } from "../postgres/targetGuard";

const USAGE = `Print one language's translation glossary, approved rows and pending drafts, as JSON. Read-only.

  bun run translate:glossary:snapshot -- --target <postgres-url> --locale zh-Hans [--allow-remote] [--status all|approved|draft] [--term "Tolerance"] [--out file.json]

--target            the database to read; TARGET_POSTGRES_URL works too. A remote host also needs --allow-remote

--status approved   rows whose live rendering is approved (pending corrections still listed under draft)
--status draft      rows with a machine draft or a saved correction waiting for approval
--term              one English term, matched case-insensitively`;

const { values } = parseArgs({
  args: process.argv.slice(2),
  options: {
    locale: { type: "string" },
    status: { type: "string", default: "all" },
    term: { type: "string" },
    out: { type: "string" },
    target: { type: "string" },
    "allow-remote": { type: "boolean", default: false },
    help: { type: "boolean", default: false },
  },
});

function details(value: GlossaryDetails) {
  return {
    variants: value.variants,
    usage_note: value.usageNote || null,
    reference: value.reference || null,
    label_only: value.labelOnly,
    match_case: value.matchCase,
  };
}

const iso = (value: number | null | undefined) => (value ? new Date(value).toISOString() : null);

async function snapshot(locale: string) {
  const [{ readGlossaryRows }, { glossaryDetailsOfRow, glossaryDetailsOfSnapshot }, { loadGlosses }, { readGlossaryReviewRows }, { readReviewEntries }] = await Promise.all([
    import("../../lib/translation/glossary.ts"),
    import("../../lib/translation/glossaryDetails.ts"),
    import("../../lib/translation/glossaryGloss.ts"),
    import("../../lib/translation/glossaryReview.ts"),
    import("../../lib/translation/reviewStore.ts"),
  ]);
  const rows = await readGlossaryRows(locale);
  const [entries, reviewRows, glosses] = await Promise.all([
    readReviewEntries(locale, "glossary"),
    readGlossaryReviewRows(locale, rows),
    loadGlosses(),
  ]);
  const drafts = new Map(entries.flatMap((entry) => (entry.draft ? [[entry.sourceId, entry] as const] : [])));
  const provenance = new Map(reviewRows.map((row) => [row.term, row.review_provenance]));
  const wanted = values.term?.trim().toLowerCase();
  const terms = rows
    .filter((row) => !wanted || row.term.toLowerCase() === wanted)
    .map((row: TranslationGlossaryRow) => {
      const review = drafts.get(row.term);
      const approved = row.status === "approved"
        ? {
            target: row.target,
            kind: row.kind,
            ...details(glossaryDetailsOfRow(row)),
            provenance: provenance.get(row.term) === "human_review" ? "human_review" : "legacy_unverified",
            reviewed_at: iso(row.reviewed_at),
          }
        : null;
      const draft = review?.draft
        ? {
            target: review.draft.target,
            kind: review.draft.context || row.kind,
            ...details(glossaryDetailsOfSnapshot(review.draft)),
            source: "human",
            saved_at: iso(review.updatedAt),
          }
        : row.status === "draft"
          ? { target: row.target, kind: row.kind, ...details(glossaryDetailsOfRow(row)), source: row.source, saved_at: iso(row.updated_at) }
          : null;
      return { term: row.term, kind: row.kind, gloss: glosses[row.term] ?? null, approved, draft };
    })
    .filter((entry) =>
      values.status === "approved" ? entry.approved !== null
        : values.status === "draft" ? entry.draft !== null
          : true);
  return {
    locale,
    exported_at: new Date().toISOString(),
    note: "Read-only snapshot of translationGlossary and pending glossary review drafts. approved is the live rendering every translation uses; draft is a machine draft or a saved correction that a translator has not approved yet.",
    counts: {
      terms: terms.length,
      approved: terms.filter((entry) => entry.approved).length,
      pending_drafts: terms.filter((entry) => entry.draft).length,
      approved_with_pending_correction: terms.filter((entry) => entry.approved && entry.draft).length,
    },
    terms,
  };
}

async function main() {
  if (values.help) {
    console.log(USAGE);
    return;
  }
  const locale = glossaryLanguages.find((language) => language.code.toLowerCase() === values.locale?.trim().toLowerCase())?.code;
  if (!locale) throw new Error(`--locale is required and must be one of: ${glossaryLanguages.map((language) => language.code).join(", ")}\n\n${USAGE}`);
  if (!["all", "approved", "draft"].includes(values.status ?? "")) throw new Error(`--status must be all, approved or draft\n\n${USAGE}`);
  const { url: target } = resolvePostgresTarget({ argv: process.argv.slice(2), env: process.env, explicitOnly: true });
  if (!target) throw new Error("Pass --target <postgres-url> or set TARGET_POSTGRES_URL");
  guardTarget(target, values["allow-remote"]);
  process.env.DATA_BACKEND = "postgres";
  process.env.DATA_WRITES_FROZEN = "1";
  process.env.POSTGRES_POOLED_URL = target;
  delete process.env.POSTGRES_DIRECT_URL;
  const { getPostgresClient } = await import("../../lib/postgres/runtime/backend.ts");
  try {
    const document = `${JSON.stringify(await snapshot(locale), null, 2)}\n`;
    if (values.out) {
      await writeFile(values.out, document);
      console.error(`Wrote ${values.out}`);
    } else {
      process.stdout.write(document);
    }
  } finally {
    await getPostgresClient().end();
  }
}

try {
  await main();
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
}
