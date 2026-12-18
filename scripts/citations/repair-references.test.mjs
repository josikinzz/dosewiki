import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";

import {
  RepairRefusal,
  assertOnlyTargetedReferencesChanged,
  assertProseInvariant,
  buildRepairPlan,
  fitReferenceId,
  validateRepairManifest,
  verifyRepairedReferences,
} from "./repair-references-lib.mjs";
import { main } from "./repair-references.mjs";
import { isOfficialLegalHost, officialLegalLinkHost } from "./official-legal-hosts.mjs";
import { referenceSchema } from "../../src/schema/substance/shared.ts";

const SLUG = "testdrug";
const OLD_ID = "testdrug-nmda-pmc0000001";
const NEW_ID = "doi-10-1000-right-2";
const KEEP_ID = "doi-10-1000-keep";
const EMPTY_RANGE = Object.freeze({ min: null, max: null, unit: "" });

function makeArticle({ clusteredOnly = false } = {}) {
  return {
    id: 1,
    slug: SLUG,
    title: "Testdrug",
    summary: clusteredOnly
      ? `Testdrug blocks NMDA receptors.[cite:${OLD_ID}][cite:${KEEP_ID}] It is sold online.[cite:${KEEP_ID}]`
      : `Testdrug blocks NMDA receptors.[cite:${OLD_ID}] It is sold online.[cite:${KEEP_ID}][citation-needed]`,
    pharmacology: {
      pharmacodynamics: `It binds the PCP site.[cite:${OLD_ID}] [cite:${KEEP_ID}]`,
      pharmacokinetics: "Unknown.",
      binding_sites: [],
      metabolites: [],
    },
    dosage: {
      routes: [{
        route: "oral",
        bioavailability: "",
        bioavailability_notes: "",
        notes: "",
        dose_ranges: { threshold: EMPTY_RANGE, light: EMPTY_RANGE, moderate: EMPTY_RANGE, strong: EMPTY_RANGE, heavy: EMPTY_RANGE },
        reference_ids: clusteredOnly ? [OLD_ID, KEEP_ID] : [OLD_ID],
      }],
      plateau_dosing: null,
    },
    legality: { countries: { GB: { status: "Controlled", notes: `Class B.[cite:${KEEP_ID}]` } } },
    editorial_review: { status: "needed", note: `[cite:${OLD_ID}]` },
    references: [
      {
        id: OLD_ID,
        type: "journal_article",
        title: "Testdrug: a new NMDA antagonist",
        authors: [],
        doi: "10.1000/wrong.1",
        pmid: null,
        url: "https://example.org/pmc/0000001/",
        sourceType: "primary_literature",
        quality: "high",
      },
      {
        id: KEEP_ID,
        type: "journal_article",
        title: "Kept sourse",
        authors: ["A. Author"],
        doi: "10.1000/keep",
        url: "https://example.org/keep",
        sourceType: "primary_literature",
        quality: "high",
      },
    ],
  };
}

function manifestWith(operations) {
  return {
    batchId: "batch-test-2026-12-08",
    scope: "public",
    generatedAt: "2026-12-08T00:00:00Z",
    operations,
  };
}

const REPLACE = Object.freeze({
  slug: SLUG,
  action: "replace_identifier",
  referenceId: OLD_ID,
  expect: { doi: "10.1000/wrong.1", pmid: null, title: "Testdrug: a new NMDA antagonist" },
  patch: { doi: "10.1000/right.2", pmid: "12345678" },
});

const RETITLE = Object.freeze({
  slug: SLUG,
  action: "update_metadata",
  referenceId: KEEP_ID,
  expect: { title: "Kept sourse" },
  patch: { title: "Kept source" },
});

const CUT_LINK = "https://doi.org/10.1000/wrong.1";
const FULL_LINK = "https://doi.org/10.1000/right.2";

function withCutLink(article) {
  article.references[0].url = CUT_LINK;
  return article;
}

function withLink(url, op = REPLACE) {
  return { ...op, expect: { ...op.expect, url: CUT_LINK }, patch: { ...op.patch, url } };
}

function retainedCopy(overrides = {}) {
  return {
    id: NEW_ID,
    type: "journal_article",
    title: "Testdrug: a new NMDA antagonist",
    authors: [],
    doi: "10.1000/right.2",
    pmid: "12345678",
    url: "https://pubmed.ncbi.nlm.nih.gov/12345678/",
    sourceType: "primary_literature",
    quality: "high",
    ...overrides,
  };
}

const FILL_RETAINED_AUTHORS = Object.freeze({
  slug: SLUG,
  action: "update_metadata",
  referenceId: NEW_ID,
  expect: { title: "Testdrug: a new NMDA antagonist", authors: [] },
  patch: { authors: ["A. Author"] },
});

function verifierReturning(status) {
  return vi.fn(async () => ({ status, findings: status === "verified" ? [] : [{ code: status, field: "doi", message: `doi is ${status}` }], resolved: { doi: null, pmid: null } }));
}

async function plan(article, operations, verifyIdentity = verifierReturning("verified")) {
  return buildRepairPlan({ article, manifest: manifestWith(operations), slug: SLUG, verifyIdentity });
}

async function refusal(promise) {
  try {
    await promise;
  } catch (error) {
    expect(error).toBeInstanceOf(RepairRefusal);
    return error;
  }
  throw new Error("expected a RepairRefusal");
}

describe("reference repair plan", () => {
  it("cuts an identifier change over to a new deterministic id and re-points every marker", async () => {
    const article = makeArticle();
    const verifyIdentity = verifierReturning("verified");
    const result = await plan(article, [REPLACE], verifyIdentity);
    const after = result.articleAfter;

    expect(result.operations[0].cutover).toEqual({ from: OLD_ID, to: NEW_ID, reason: "identity" });
    expect(result.operations[0].markers).toEqual([
      { fieldPath: "summary", count: 1 },
      { fieldPath: "pharmacology.pharmacodynamics", count: 1 },
      { fieldPath: "dosage.routes[0].reference_ids", count: 1 },
    ]);
    expect(after.summary).toBe(article.summary.replace(`[cite:${OLD_ID}]`, `[cite:${NEW_ID}]`));
    expect(after.pharmacology.pharmacodynamics).toBe(`It binds the PCP site.[cite:${NEW_ID}] [cite:${KEEP_ID}]`);
    expect(after.dosage.routes[0].reference_ids).toEqual([NEW_ID]);
    expect(after.editorial_review).toEqual(article.editorial_review);
    expect(after.references.map((reference) => reference.id)).toEqual([NEW_ID, KEEP_ID]);
    expect(after.references[0]).toMatchObject({ doi: "10.1000/right.2", pmid: "12345678", url: article.references[0].url });
    expect(after.references[1]).toEqual(article.references[1]);
    expect(result.referenceIdRemap).toEqual({ [OLD_ID]: NEW_ID });
    expect(verifyIdentity).toHaveBeenCalledTimes(1);
    expect(verifyIdentity.mock.calls[0][0]).toMatchObject({ id: NEW_ID, doi: "10.1000/right.2", pmid: "12345678" });
  });

  it("converges: a rerun against the repaired article skips every operation", async () => {
    const first = await plan(makeArticle(), [REPLACE, RETITLE]);
    expect(first.totals).toMatchObject({ apply: 2, cutovers: 1 });

    const verifyIdentity = verifierReturning("verified");
    const rerun = await plan(first.articleAfter, [REPLACE, RETITLE], verifyIdentity);
    expect(rerun.changed).toBe(false);
    expect(rerun.operations.map((entry) => entry.status)).toEqual(["already_applied", "already_applied"]);
    expect(rerun.operations[0].resolvedReferenceId).toBe(NEW_ID);
    expect(rerun.articleAfter).toEqual(first.articleAfter);
    expect(verifyIdentity).not.toHaveBeenCalled();
  });

  it("refuses to copy an identifier another reference carries unless mergeInto moves the markers to it", async () => {
    const article = makeArticle();
    const retained = {
      id: NEW_ID,
      type: "journal_article",
      title: "Testdrug: a new NMDA antagonist",
      authors: [],
      doi: "10.1000/right.2",
      pmid: "12345678",
      url: "https://doi.org/10.1000/right.2",
      sourceType: "primary_literature",
      quality: "high",
    };
    article.references.push(retained);

    const duplicate = await refusal(plan(article, [REPLACE]));
    expect(duplicate.code).toBe("duplicate_identifier");

    const merge = { ...REPLACE, mergeInto: NEW_ID };
    const merged = await plan(article, [merge]);
    expect(merged.articleAfter.references).toEqual([article.references[1], retained]);
    expect(merged.articleAfter.summary).toBe(article.summary.replace(`[cite:${OLD_ID}]`, `[cite:${NEW_ID}]`));
    expect(merged.articleAfter.dosage.routes[0].reference_ids).toEqual([NEW_ID]);

    const rerun = await plan(merged.articleAfter, [merge]);
    expect(rerun.changed).toBe(false);
  });

  it("refuses a merge when the merged reference's own title does not match the patched identifiers", async () => {
    const article = makeArticle();
    article.references.push({
      id: NEW_ID,
      type: "journal_article",
      title: "Hepatocyte metabolism of an unrelated compound",
      authors: [],
      doi: "10.1000/right.2",
      pmid: "12345678",
      url: "https://doi.org/10.1000/right.2",
      sourceType: "primary_literature",
      quality: "high",
    });
    const verifyIdentity = vi.fn(async (reference) => (reference.id === NEW_ID
      ? { status: "verified", findings: [], resolved: { doi: null, pmid: null } }
      : {
        status: "mismatch",
        findings: [{ code: "doi_title_mismatch", field: "doi", message: "the stored title names another paper" }],
        resolved: { doi: null, pmid: null },
      }));

    const error = await refusal(plan(article, [{ ...REPLACE, mergeInto: NEW_ID }], verifyIdentity));
    expect(error.code).toBe("identity_not_verified");
    expect(error.message).toContain(`${SLUG}/${OLD_ID} resolved as mismatch`);
    expect(verifyIdentity.mock.calls[0][0]).toMatchObject({
      id: OLD_ID,
      title: "Testdrug: a new NMDA antagonist",
      doi: "10.1000/right.2",
      pmid: "12345678",
    });
  });

  it("refuses when a live value differs from the manifest expectation", async () => {
    const verifyIdentity = verifierReturning("verified");
    const stale = { ...REPLACE, expect: { ...REPLACE.expect, doi: "10.1000/other.9" } };
    const error = await refusal(plan(makeArticle(), [stale], verifyIdentity));
    expect(error.code).toBe("expect_mismatch");
    expect(verifyIdentity).not.toHaveBeenCalled();
  });

  it.each(["mismatch", "dead", "malformed", "unverifiable", "no_identifier"])(
    "refuses an identifier the verifier reports as %s",
    async (status) => {
      const error = await refusal(plan(makeArticle(), [REPLACE], verifierReturning(status)));
      expect(error.code).toBe("identity_not_verified");
    },
  );

  it("refuses any change to prose or to the marker count", () => {
    const before = makeArticle();
    const reworded = { ...before, summary: before.summary.replace("blocks", "antagonises") };
    expect(() => assertProseInvariant(before, reworded)).toThrow(/prose_changed: summary/);

    const dropped = { ...before, pharmacology: { ...before.pharmacology, pharmacodynamics: "It binds the PCP site. " } };
    expect(() => assertProseInvariant(before, dropped)).toThrow(/marker_count_changed: pharmacology\.pharmacodynamics/);

    const retyped = { ...before, dosage: { ...before.dosage, routes: [{ ...before.dosage.routes[0], reference_ids: [] }] } };
    expect(() => assertProseInvariant(before, retyped)).toThrow(/marker_count_changed/);
  });

  it("refuses remove_reference when a claim would lose its last citation", async () => {
    const remove = { slug: SLUG, action: "remove_reference", referenceId: OLD_ID, expect: { doi: "10.1000/wrong.1" } };
    const error = await refusal(plan(makeArticle(), [remove]));
    expect(error.code).toBe("claim_would_lose_last_citation");
    expect(error.details.orphaned.map((spot) => spot.fieldPath)).toEqual(["summary", "dosage.routes[0].reference_ids"]);
  });

  it("removes a reference without owner sign-off when every claim keeps another citation", async () => {
    const article = makeArticle({ clusteredOnly: true });
    const remove = { slug: SLUG, action: "remove_reference", referenceId: OLD_ID, expect: { doi: "10.1000/wrong.1" } };
    const result = await plan(article, [remove]);
    expect(result.articleAfter.references).toEqual([article.references[1]]);
    expect(result.articleAfter.summary).toBe(`Testdrug blocks NMDA receptors.[cite:${KEEP_ID}] It is sold online.[cite:${KEEP_ID}]`);
    expect(result.articleAfter.dosage.routes[0].reference_ids).toEqual([KEEP_ID]);
    expect(result.totals.markersRemoved).toBe(3);
    expect(verifyRepairedReferences({ plan: result, article: result.articleAfter }).ok).toBe(true);
  });

  it("removes an uncited reference and reports already applied on a rerun", async () => {
    const article = makeArticle();
    article.references.push({ ...retainedCopy({ id: "doi-10-1000-orphan", doi: "10.1000/orphan", pmid: null, url: "https://example.org/orphan" }) });
    const remove = { slug: SLUG, action: "remove_reference", referenceId: "doi-10-1000-orphan", expect: { doi: "10.1000/orphan" } };
    const result = await plan(article, [remove]);
    expect(result.articleAfter.references.map((reference) => reference.id)).toEqual([OLD_ID, KEEP_ID]);
    expect(result.totals.markersRemoved).toBe(0);
    const rerun = await plan(result.articleAfter, [remove]);
    expect(rerun.changed).toBe(false);
  });

  it.each([
    ["a title change", { title: "Feline circadian rhythms in suburban households" }],
    ["a metadata-only edit", { authors: ["B. Author"] }],
  ])("refuses %s on a DOI-bearing reference whose patched identity does not verify", async (_label, patch) => {
    const verifyIdentity = verifierReturning("mismatch");
    const edit = { ...RETITLE, expect: { title: "Kept sourse", authors: ["A. Author"] }, patch };
    const error = await refusal(plan(makeArticle(), [edit], verifyIdentity));
    expect(error.code).toBe("identity_not_verified");
    expect(verifyIdentity.mock.calls[0][0]).toMatchObject({ id: KEEP_ID, doi: "10.1000/keep", ...patch });
  });

  it("refuses a URL that brings in a PMID unless the identity check verifies it", async () => {
    const article = makeArticle();
    const page = {
      id: "example-org-testdrug",
      type: "webpage",
      title: "Testdrug overview",
      authors: [],
      url: "https://example.org/testdrug",
      sourceType: "unknown",
      quality: "fallback",
    };
    article.references.push(page);
    const move = (url) => ({ slug: SLUG, action: "update_url", referenceId: page.id, expect: { url: page.url }, patch: { url } });
    const pubmed = move("https://pubmed.ncbi.nlm.nih.gov/12345678/");

    for (const status of ["no_identifier", "mismatch", "unverifiable"]) {
      const error = await refusal(plan(article, [pubmed], verifierReturning(status)));
      expect(error.code).toBe("identity_not_verified");
    }
    const verified = await plan(article, [pubmed], verifierReturning("verified"));
    expect(verified.articleAfter.references.at(-1).url).toBe("https://pubmed.ncbi.nlm.nih.gov/12345678/");

    const plain = await plan(article, [move("https://example.org/testdrug/overview")], verifierReturning("no_identifier"));
    expect(plain.totals.apply).toBe(1);
  });

  it("refuses a doi.org or PubMed URL that names another record than the identifier fields, even when verified", async () => {
    const relink = (url) => ({
      slug: SLUG,
      action: "update_url",
      referenceId: OLD_ID,
      expect: { url: "https://example.org/pmc/0000001/" },
      patch: { url },
    });
    for (const url of ["https://pubmed.ncbi.nlm.nih.gov/87654321/", "https://doi.org/10.1000/other.3"]) {
      const error = await refusal(plan(makeArticle(), [REPLACE, relink(url)]));
      expect(error.code).toBe("identity_url_conflict");
    }
    const together = await plan(makeArticle(), [REPLACE, relink("https://doi.org/10.1000/right.2")]);
    expect(together.totals.apply).toBe(2);
  });

  it("replaces a cut doi.org link together with its identifier and still refuses a link naming another DOI", async () => {
    const article = withCutLink(makeArticle());
    const together = withLink(FULL_LINK);
    const result = await plan(article, [together]);
    expect(result.articleAfter.references[0]).toMatchObject({ id: NEW_ID, doi: "10.1000/right.2", url: FULL_LINK });

    const rerun = await plan(result.articleAfter, [together]);
    expect(rerun.operations[0]).toMatchObject({ status: "already_applied", resolvedReferenceId: NEW_ID });

    for (const url of ["https://doi.org/10.1000/other.3", `${FULL_LINK}).`, `${FULL_LINK}%3Cx`, "https://pubmed.ncbi.nlm.nih.gov/87654321/"]) {
      expect((await refusal(plan(article, [withLink(url)]))).code).toBe("invalid_manifest");
    }
  });

  it("lets replace_identifier carry a url only as an identifier link beside an identifier, replacing an identifier link", async () => {
    const article = withCutLink(makeArticle());
    for (const op of [
      { ...withLink(FULL_LINK), patch: { url: FULL_LINK } },
      withLink("https://example.org/right.2"),
      { ...REPLACE, patch: { ...REPLACE.patch, url: FULL_LINK } },
    ]) {
      expect((await refusal(plan(article, [op]))).code).toBe("invalid_manifest");
    }

    const publisher = { ...withLink(FULL_LINK), expect: { ...REPLACE.expect, url: "https://example.org/pmc/0000001/" } };
    expect((await refusal(plan(makeArticle(), [publisher]))).code).toBe("url_not_identifier_link");

    const pubmed = await plan(article, [withLink("https://pubmed.ncbi.nlm.nih.gov/12345678/")]);
    expect(pubmed.articleAfter.references[0].url).toBe("https://pubmed.ncbi.nlm.nih.gov/12345678/");
  });

  it("merges a reference with a cut link into one that keeps its own link, and a rerun reports already applied", async () => {
    const article = withCutLink(makeArticle());
    const retained = retainedCopy();
    article.references.push(retained);
    const merge = { ...withLink(FULL_LINK), mergeInto: NEW_ID };
    const verifyIdentity = verifierReturning("verified");

    const merged = await plan(article, [merge], verifyIdentity);
    expect(merged.articleAfter.references).toEqual([article.references[1], retained]);
    expect(verifyIdentity.mock.calls[0][0]).toMatchObject({ id: OLD_ID, doi: "10.1000/right.2", url: FULL_LINK });
    expect(verifyRepairedReferences({ plan: merged, article: merged.articleAfter }).ok).toBe(true);

    const rerun = await plan(merged.articleAfter, [merge]);
    expect(rerun.operations[0]).toMatchObject({ status: "already_applied", resolvedReferenceId: NEW_ID });
  });

  it("edits the retained reference in the same run as the merge that keeps it, in either order", async () => {
    const article = makeArticle();
    article.references.push(retainedCopy());
    const merge = { ...REPLACE, mergeInto: NEW_ID };

    const mergeFirst = await plan(article, [merge, FILL_RETAINED_AUTHORS]);
    expect(mergeFirst.articleAfter.references).toEqual([article.references[1], retainedCopy({ authors: ["A. Author"] })]);
    expect(mergeFirst.operations[1]).toMatchObject({ status: "apply", resolvedReferenceId: NEW_ID });

    const editFirst = await plan(article, [FILL_RETAINED_AUTHORS, merge]);
    expect(editFirst.articleAfter).toEqual(mergeFirst.articleAfter);
  });

  it("still refuses a change no operation names after a merge, including an edit made through the merged id", async () => {
    const article = makeArticle();
    article.references.push(retainedCopy());
    const targets = new Map([
      [OLD_ID, { finalId: NEW_ID, fields: new Set(), merged: true }],
      [NEW_ID, { finalId: NEW_ID, fields: new Set(["authors"]) }],
    ]);
    const after = [article.references[1], retainedCopy({ authors: ["A. Author"] })];
    expect(() => assertOnlyTargetedReferencesChanged(article.references, after, targets)).not.toThrow();
    expect(() => assertOnlyTargetedReferencesChanged(article.references, [after[0], { ...after[1], year: 1999 }], targets))
      .toThrow(/untargeted_field_changed/);
    expect(() => assertOnlyTargetedReferencesChanged(article.references, [{ ...after[0], title: "Kept source" }, after[1]], targets))
      .toThrow(/untargeted_reference_changed/);

    const throughMerged = { ...FILL_RETAINED_AUTHORS, referenceId: OLD_ID };
    const error = await refusal(plan(article, [{ ...REPLACE, mergeInto: NEW_ID }, throughMerged]));
    expect(error.code).toBe("merged_reference_named");
  });

  it("collapses a merged marker into the retained marker so each claim cites the retained source once", async () => {
    const article = makeArticle({ clusteredOnly: true });
    const merge = {
      slug: SLUG,
      action: "replace_identifier",
      referenceId: OLD_ID,
      expect: { doi: "10.1000/wrong.1" },
      patch: { doi: "10.1000/keep" },
      mergeInto: KEEP_ID,
    };
    const result = await plan(article, [merge]);
    const after = result.articleAfter;
    expect(after.summary).toBe(`Testdrug blocks NMDA receptors.[cite:${KEEP_ID}] It is sold online.[cite:${KEEP_ID}]`);
    expect(after.pharmacology.pharmacodynamics).toBe(`It binds the PCP site.[cite:${KEEP_ID}] `);
    expect(after.dosage.routes[0].reference_ids).toEqual([KEEP_ID]);
    expect(result.operations[0].collapsed).toEqual([
      { fieldPath: "summary", count: 1 },
      { fieldPath: "pharmacology.pharmacodynamics", count: 1 },
      { fieldPath: "dosage.routes[0].reference_ids", count: 1 },
    ]);
    expect(result.totals).toMatchObject({ markersCollapsed: 3, markersRepointed: 0 });
    expect(() => assertProseInvariant(article, after)).toThrow(/marker_count_changed/);
  });

  it("repairs beside references that share one id but refuses to target or merge into a shared id", async () => {
    const article = makeArticle();
    const SHARED_ID = "example-org-statute";
    const first = referenceSchema.parse({
      id: SHARED_ID,
      type: "webpage",
      title: "Example statute, section 1",
      authors: [],
      url: "https://example.org/statute/1",
      sourceType: "government_or_regulatory",
      quality: "high",
    });
    const second = { ...first, title: "Example statute, section 2", url: "https://example.org/statute/2" };
    article.references.push(first, second);

    const result = await plan(article, [REPLACE]);
    expect(result.articleAfter.references.slice(2)).toEqual([first, second]);

    const targeted = { slug: SLUG, action: "update_url", referenceId: SHARED_ID, expect: { url: first.url }, patch: { url: "https://example.org/statute/1a" } };
    expect((await refusal(plan(article, [targeted]))).code).toBe("duplicate_reference_id");
    expect((await refusal(plan(article, [{ ...REPLACE, mergeInto: SHARED_ID }]))).code).toBe("duplicate_reference_id");
  });

  it("treats DOIs that differ only in case as one identifier", async () => {
    const article = makeArticle({ clusteredOnly: true });
    article.references[1].doi = "10.1000/KEEP";
    const merge = {
      slug: SLUG,
      action: "replace_identifier",
      referenceId: OLD_ID,
      expect: { doi: "10.1000/WRONG.1" },
      patch: { doi: "10.1000/keep" },
      mergeInto: KEEP_ID,
    };
    const merged = await plan(article, [merge]);
    expect(merged.operations[0].cutover).toEqual({ from: OLD_ID, to: KEEP_ID, merged: true });
    const rerun = await plan(merged.articleAfter, [merge]);
    expect(rerun.changed).toBe(false);
  });

  it("refuses to move a non-government marker inside legality text before any lookup", async () => {
    const article = makeArticle();
    article.legality.countries.GB.notes = `Class B.[cite:${OLD_ID}][cite:${KEEP_ID}]`;
    const verifyIdentity = verifierReturning("verified");
    const error = await refusal(plan(article, [REPLACE], verifyIdentity));
    expect(error.code).toBe("legality_cites_non_government_source");
    expect(error.message).toContain(OLD_ID);
    expect(error.details.fields).toEqual(["legality.countries.GB.notes"]);
    expect(verifyIdentity).not.toHaveBeenCalled();
  });
});

const LAW_ID = `example-gov-${"controlled-substances-act-schedule-".repeat(5)}item-7`;
const GAZETTE_ID = `example-gov-${"official-gazette-notice-amending-the-schedule-".repeat(3)}2026`;
const DEAD_LAW_URL = "https://laws.example.gov/old/csa.html";
const LIVE_LAW_URL = "https://www.legislation.example.gov/csa/schedule";

function legalityArticle() {
  const article = makeArticle();
  article.legality.countries.GB = {
    status: "Controlled",
    canonicalStatus: "prohibited",
    notes: `Class B.[cite:${KEEP_ID}]`,
    instrument: `Controlled Substances Act[cite:${LAW_ID}][cite:${GAZETTE_ID}]`,
  };
  article.references.push(
    { id: LAW_ID, type: "webpage", title: "Controlled Substances Act, Schedule I", authors: [], url: DEAD_LAW_URL, sourceType: "unknown", quality: "fallback" },
    { id: GAZETTE_ID, type: "webpage", title: "Official Gazette notice", authors: [], url: "https://gazette.example.gov/2026/7", sourceType: "unknown", quality: "fallback" },
  );
  return article;
}

function relink(patch = {}, expect = {}) {
  return {
    slug: SLUG,
    action: "update_url",
    referenceId: LAW_ID,
    expect: { url: DEAD_LAW_URL, sourceType: "unknown", ...expect },
    patch: { url: LIVE_LAW_URL, sourceType: "government_or_regulatory", ...patch },
  };
}

const PROMOTE_GAZETTE = Object.freeze({
  slug: SLUG,
  action: "update_metadata",
  referenceId: GAZETTE_ID,
  expect: { url: "https://gazette.example.gov/2026/7", sourceType: "unknown" },
  patch: { sourceType: "government_or_regulatory" },
});

describe("legality reference repair", () => {
  it("relinks a legality source on an official host, marks it a government source, and fits over-long ids", async () => {
    expect(LAW_ID.length).toBeGreaterThan(128);
    const article = legalityArticle();
    const result = await plan(article, [relink(), PROMOTE_GAZETTE], verifierReturning("no_identifier"));
    const [law, gazette] = result.operations;
    expect(law.cutover).toMatchObject({ from: LAW_ID, reason: "identity" });
    expect(gazette.cutover).toMatchObject({ from: GAZETTE_ID, reason: "invalid_id" });
    const instrument = result.articleAfter.legality.countries.GB.instrument;
    expect(instrument).toBe(`Controlled Substances Act[cite:${law.cutover.to}][cite:${gazette.cutover.to}]`);
    for (const id of [law.cutover.to, gazette.cutover.to]) {
      expect(id).toMatch(/^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/);
      expect(result.articleAfter.references.find((reference) => reference.id === id).sourceType).toBe("government_or_regulatory");
    }
    expect(result.articleAfter.references.some((reference) => [LAW_ID, GAZETTE_ID].includes(reference.id))).toBe(false);
    expect(result.changed).toBe(true);
    expect(result.serverReferences.map((reference) => reference.id)).toEqual([law.cutover.to, gazette.cutover.to]);
  });

  it("refuses a rewritten legality field while a co-cited source is not marked a government source", async () => {
    const error = await refusal(plan(legalityArticle(), [relink()], verifierReturning("no_identifier")));
    expect(error.code).toBe("legality_cocited_non_government_source");
    expect(error.details.references.map((reference) => [reference.id, reference.official])).toEqual([[GAZETTE_ID, true]]);
    expect(error.message).toContain("add an update_metadata operation");
  });

  it.each([
    ["https://pubchem.ncbi.nlm.nih.gov/compound/1234", "pubchem.ncbi.nlm.nih.gov"],
    ["https://pubmed.ncbi.nlm.nih.gov/12345678/", "pubmed.ncbi.nlm.nih.gov"],
    ["https://shop.example.com/csa.html", "shop.example.com"],
  ])("refuses to mark a legality source on %s as a government source", async (url, host) => {
    const verifyIdentity = verifierReturning("no_identifier");
    const error = await refusal(plan(legalityArticle(), [relink({ url }), PROMOTE_GAZETTE], verifyIdentity));
    expect(error.code).toBe("not_official_legal_host");
    expect(error.details).toEqual({ referenceId: LAW_ID, host });
    expect(verifyIdentity).not.toHaveBeenCalled();
  });

  it("refuses to relink a legality source already marked a government source to a non-official host", async () => {
    const article = legalityArticle();
    article.references.find((reference) => reference.id === LAW_ID).sourceType = "government_or_regulatory";
    const op = { ...relink({ url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC1234567/" }, { sourceType: "government_or_regulatory" }) };
    delete op.patch.sourceType;
    delete op.expect.sourceType;
    const error = await refusal(plan(article, [op, PROMOTE_GAZETTE], verifierReturning("no_identifier")));
    expect(error.code).toBe("not_official_legal_host");
  });

  it("accepts a government source whose only link is an archived capture of an official page", async () => {
    const article = legalityArticle();
    const archived = `https://web.archive.org/web/20260101000000/${DEAD_LAW_URL}`;
    const result = await plan(article, [relink({ url: archived }), PROMOTE_GAZETTE], verifierReturning("no_identifier"));
    expect(result.changed).toBe(true);
  });

  it("lets a manifest set sourceType only to government_or_regulatory", () => {
    const errors = validateRepairManifest(manifestWith([relink({ sourceType: "primary_literature" })]));
    expect(errors).toEqual([expect.stringContaining("operations[0].patch.sourceType: may only be set to government_or_regulatory")]);
  });

  it("fits a generated id under 128 characters with a stable hash suffix", () => {
    const long = `doi-10-1000-${"segment-".repeat(30)}end`;
    expect(fitReferenceId(long)).toBe(fitReferenceId(long));
    expect(fitReferenceId(long).length).toBeLessThanOrEqual(122);
    expect(fitReferenceId(long)).toMatch(/^doi-10-1000-segment-.*-[0-9a-f]{10}$/);
    expect(fitReferenceId(`${long}-x`)).not.toBe(fitReferenceId(long));
    expect(fitReferenceId("url-example-0a1b2c3d")).toBe("url-example-0a1b2c3d");
  });

  it("rejects open-registration pseudo-government domains and non-legal research hosts", () => {
    for (const host of [
      "anything.gov.io",
      "example.go.to",
      "example.gov.de",
      "example.go.eu",
      "example.gc.ai",
      "example.mil.co",
      "example.govt.me",
      "webbook.nist.gov",
      "osti.gov",
      "medlineplus.gov",
      "drugabuse.gov",
      "cdc.gov",
      "emcdda.europa.eu",
      "pubmed.ncbi.nlm.nih.gov",
      "www.consultant.ru",
      "www.law.cornell.edu",
      "lagen.nu",
      "he.wikisource.org",
      "datalegis.net",
      "example.state.us",
      "state.ny.us.example.com",
      "shop.gov.vg",
      "shop.gov.se",
    ]) {
      expect(isOfficialLegalHost(host), host).toBe(false);
    }
    for (const host of [
      "www.legislation.gov.uk",
      "laws-lois.justice.gc.ca",
      "www.govinfo.gov",
      "cdc.gov.kh",
      "aplikace.mvcr.cz",
      "vsrf.ru",
      "lovdata.no",
      "rkrattsbaser.gov.se",
      "www.leg.state.fl.us",
      "www.incb.org",
      "anvisalegis.datalegis.net",
    ]) {
      expect(isOfficialLegalHost(host), host).toBe(true);
    }
  });

  it("accepts the national legal registers and regulators surfaced by the legality waves", () => {
    for (const host of [
      "www.cbz.si",
      "vapris.vvkt.lt",
      "www.e-tar.lt",
      "www.reglugerd.is",
      "pta.agri.ee",
      "www.hellenicparliament.gr",
      "www.ministryofjustice.gr",
      "www.ms.ro",
      "edirect.e-guvernare.ro",
      "njt.hu",
      "pravo.by",
      "adilet.zan.kz",
      "www.drlz.com.ua",
      "www.impo.com.uy",
      "jis.gov.jm",
      "moh.gov.jm",
      "sjconsulta.csjn.gov.ar",
      "www.scc-csc.ca",
    ]) {
      expect(isOfficialLegalHost(host), host).toBe(true);
    }
  });

  it("keeps lookalikes and the parents of exact official hosts rejected", () => {
    for (const host of [
      "agri.ee",
      "e-guvernare.ro",
      "zan.kz",
      "com.ua",
      "com.uy",
      "gov.ar",
      "shop.gov.ar",
      "drlz.com.ua.example.com",
      "notcbz.si",
      "fake-njt.hu",
      "pravo.by.example.com",
      "scc-csc.ca.example.net",
      "jm",
      "gov.jm.example.com",
    ]) {
      expect(isOfficialLegalHost(host), host).toBe(false);
    }
    expect(officialLegalLinkHost({ url: "https://www.example.com/njt.hu/law" })).toEqual({
      host: "www.example.com",
      official: false,
    });
    expect(officialLegalLinkHost({
      url: null,
      archiveUrl: "https://web.archive.org/web/20250101000000/https://njt.hu/jogszabaly/2012-100-00-00",
    })).toEqual({ host: "njt.hu", official: true });
  });

  it("accepts the official hosts surfaced by the OCR legality wave and keeps their parents and lookalikes rejected", () => {
    for (const url of [
      "https://laws.gov.vg/Laws/drugs-prevention-of-misuse-act",
      "https://www.medicinpriser.dk/default.aspx",
      "https://medicinpriser.dk/Default.aspx?id=15",
      "https://www.ddfcambodia.com/national-medicines-formulary",
      "https://ddfcambodia.com/",
      "https://www.kada-ad.or.kr/kada?where=anti/anti_list",
      "https://www.potravinynapranyri.cz/",
    ]) {
      expect(officialLegalLinkHost({ url }).official, url).toBe(true);
    }
    for (const host of [
      "shop.gov.vg",
      "gov.vg",
      "notlaws.gov.vg",
      "laws.gov.vg.example.com",
      "fakemedicinpriser.dk",
      "medicinpriser.dk.example.com",
      "cambodia.com",
      "ddf-cambodia.com",
      "ddfcambodia.com.example.net",
      "or.kr",
      "kada.or.kr.example.com",
      "kada-ad.example.or.kr",
      "potraviny.cz",
      "potravinynapranyri.cz.example.com",
    ]) {
      expect(isOfficialLegalHost(host), host).toBe(false);
    }
    expect(officialLegalLinkHost({
      url: null,
      archiveUrl: "https://web.archive.org/web/20250101000000/https://laws.gov.vg/Laws/drugs-prevention-of-misuse-act",
    })).toEqual({ host: "laws.gov.vg", official: true });
  });

  it("accepts the Phase 7 sovereign government, parliament, gazette, and regulator hosts and keeps non-official sources rejected", () => {
    for (const host of [
      "www.gov.ag",
      "minfin.gov.ao",
      "www.gov.ba",
      "gisbarbados.gov.bb",
      "www.presidence.gov.bi",
      "www.gov.bw",
      "www.fiji.gov.fj",
      "www.gov.kn",
      "www.presidence.gov.mg",
      "www.vlada.gov.mk",
      "www.mohs.gov.mm",
      "www.msas.gov.mr",
      "www.gov.mv",
      "www.portaldogoverno.gov.mz",
      "www.health.gov.pg",
      "www.moh.gov.ps",
      "www.gov.pw",
      "www.parliament.gov.sb",
      "www.moh.gov.sy",
      "www.health.gov.tt",
      "www.gov.vu",
      "www.parliament.gov.zm",
      "www.parliament.go.tz",
      "www.gacetaoficial.gob.cu",
      "sgg.gouv.bj",
      "www.sante.gouv.ga",
      "www.sante.gouv.ne",
      "www.sante.gouv.tg",
      "www.bopa.ad",
      "www.consellgeneral.ad",
      "www.portaljuridicandorra.ad",
      "www.parlamento.ao",
      "www.uif.ao",
      "www.crownprince.bh",
      "www.nhra.bh",
      "www.barbadosparliament.com",
      "assemblee-nationale.bj",
      "abmed.bj",
      "www.sluzbenilist.ba",
      "www.parlament.ba",
      "skupstinabd.ba",
      "www.pravosudje.ba",
      "www.bomra.co.bw",
      "bibliotheque.senat.bi",
      "www.cecmed.cu",
      "naac.org.cy",
      "www.journal-officiel.ga",
      "www.assemblee-nationale.ga",
      "www.parlamento.gw",
      "www.government.is",
      "www.lyfjastofnun.is",
      "dotic.ir",
      "parliament.iq",
      "www.assemblee-nationale.mg",
      "www.dcn-pac.mg",
      "www.pmra.mw",
      "www.parlamento.mz",
      "www.presidence.ne",
      "www.sgg.ne",
      "anrp.ne",
      "www.slvesnik.com.mk",
      "www.sobranie.mk",
      "ustavensud.mk",
      "www.palauoek.org",
      "info.wafa.ps",
      "moj.pna.ps",
      "sgg.cg",
      "www.primature.sn",
      "www.arp.sn",
      "akn.tj",
      "ncz.tj",
      "base.mmk.tj",
      "www.republiquetogolaise.tg",
      "www.ttparliament.org",
      "www.tuvalu-legislation.tv",
      "www.parliament.ug",
      "sha.shj.ae",
      "www.vatican.va",
      "www.vaticanstate.va",
      "www.mcaz.co.zw",
      "digitallibrary.un.org",
      "www.srca.nm.gov",
      "particip.gov.md",
      "amdm.gov.md",
      "monitorul.gov.md",
      "sierralii.gov.sl",
      "pharmacyboard.gov.sl",
      "customs.gov.vc",
      "legal.gov.vc",
      "mca.vc",
      "government.co.ls",
      "lesotholii.org",
      "eswatinilii.org",
      "namiblii.org",
      "www.jfda.jo",
      "www.rceth.by",
      "files.lex.ao",
      "ogdt.gw",
      "www.lac.org.na",
      "www.malawitradeportal.com",
      "www.vie-publique.sn",
    ]) {
      expect(isOfficialLegalHost(host), host).toBe(true);
    }
    for (const host of [
      "diariandorra.ad",
      "digitalandorra.com",
      "advokat-prnjavorac.com",
      "burundi-eco.com",
      "fijivillage.com",
      "fbcnews.com.fj",
      "lexgabon.com",
      "textes.lexxika.com",
      "veritaszim.net",
      "ulii.org",
      "tanzlii.org",
      "botswanalaws.com",
      "myanmaritv.com",
      "fecongd.org",
      "nodrugs.health",
      "storage.googleapis.com",
      "cannabisfreedom.fyi",
      "alp-city.sy",
      "minsa.b-cdn.net",
      "ispmyanmar.com",
      "reformar.co.mz",
      "aimnews.org",
      "dejure.mk",
      "mchamber.mk",
      "maqam.najah.edu",
      "security-legislation.ps",
      "malawitradeportal.com",
      "skncustoms.com",
      "cfn.fin.ec",
      "documentation-anbenin.org",
      "narodnaskupstinars.net",
      "settlementinsight.com",
      "chamber.org.il",
      "wafa.ps",
      "www.wafa.ps",
      "pna.ps",
      "shj.ae",
      "mmk.tj",
      "senat.bi",
      "un.org",
      "www.un.org",
      "com.mk",
      "co.bw",
      "co.zw",
      "org.cy",
      "notbopa.ad",
      "bopa.ad.example.com",
      "fake-sluzbenilist.ba",
      "slvesnik.com.mk.example.net",
      "gov.ba.example.com",
      "shop.gov.io",
      "example.gouv.ci",
    ]) {
      expect(isOfficialLegalHost(host), host).toBe(false);
    }
    expect(officialLegalLinkHost({
      url: null,
      archiveUrl: "https://web.archive.org/web/20250101000000/https://www.slvesnik.com.mk/besplatni-izdanija.nspx",
    })).toEqual({ host: "www.slvesnik.com.mk", official: true });
    expect(officialLegalLinkHost({ url: "https://storage.googleapis.com/bopa.ad/law.pdf" }).official).toBe(false);
  });
});

const ADDED_ID = "doi-10-1000-new-3";
const NEW_PAPER = Object.freeze({
  type: "journal_article",
  title: "Testdrug pharmacology revisited",
  authors: ["C. Author"],
  doi: "10.1000/new.3",
  url: "https://doi.org/10.1000/new.3",
  sourceType: "primary_literature",
  quality: "high",
});

function addReference(patch = NEW_PAPER, extra = {}) {
  return { slug: SLUG, action: "add_reference", patch: { ...patch }, ...extra };
}

function replaceReference(patch = NEW_PAPER, extra = {}) {
  return {
    slug: SLUG,
    action: "replace_reference",
    referenceId: OLD_ID,
    expect: { doi: "10.1000/wrong.1", title: "Testdrug: a new NMDA antagonist" },
    patch: { ...patch },
    ...extra,
  };
}

function proseClaim(fieldPath, before, after, extra = {}) {
  return { slug: SLUG, action: "patch_prose_claim", fieldPath, expect: { text: before }, patch: { text: after }, ...extra };
}

function pruneLegacy(legacyField, expect) {
  return { slug: SLUG, action: "prune_legacy_citation", legacyField, expect };
}

function articleWithLegacy() {
  const article = makeArticle();
  article.citations = [
    { name: "Spam pharmacy", url: "https://shop.example.com/buy-testdrug" },
    { name: "Example review", url: "https://example.org/review" },
  ];
  article.source_citations = [
    { name: "Example source", url: "https://example.org/source" },
    { name: "Dead forum", url: "https://forum.example.net/thread/1" },
  ];
  return article;
}

describe("autonomous reference operations", () => {
  it("adds a verified reference under its deterministic id and cites it in the same manifest", async () => {
    const verifyIdentity = verifierReturning("verified");
    const cite = proseClaim("pharmacology.pharmacokinetics", "Unknown.", `Unknown.[cite:${ADDED_ID}]`);
    const result = await plan(makeArticle(), [addReference(), cite], verifyIdentity);
    expect(result.operations[0]).toMatchObject({ status: "apply", resolvedReferenceId: ADDED_ID });
    expect(result.articleAfter.references.at(-1)).toEqual({ id: ADDED_ID, ...NEW_PAPER });
    expect(result.articleAfter.pharmacology.pharmacokinetics).toBe(`Unknown.[cite:${ADDED_ID}]`);
    expect(verifyIdentity).toHaveBeenCalledTimes(1);
    expect(verifyIdentity.mock.calls[0][0]).toMatchObject({ id: ADDED_ID, doi: "10.1000/new.3" });
    expect(verifyRepairedReferences({ plan: result, article: result.articleAfter }).ok).toBe(true);

    const rerun = await plan(result.articleAfter, [addReference(), cite], verifyIdentity);
    expect(rerun.changed).toBe(false);
    expect(rerun.operations.map((entry) => entry.status)).toEqual(["already_applied", "already_applied"]);
  });

  it("adds a plain web page without an identity lookup under a free desired id and refuses a taken one", async () => {
    const verifyIdentity = verifierReturning("verified");
    const page = { type: "webpage", title: "Testdrug fact sheet", url: "https://example.org/testdrug-facts" };
    const result = await plan(makeArticle(), [addReference(page, { referenceId: "example-org-facts", expect: { absent: true } })], verifyIdentity);
    expect(result.operations[0].resolvedReferenceId).toBe("example-org-facts");
    expect(verifyIdentity).not.toHaveBeenCalled();

    const generated = await plan(makeArticle(), [addReference(page)], verifyIdentity);
    expect(generated.operations[0].resolvedReferenceId).toMatch(/^url-/);
    for (const options of [{ referenceId: KEEP_ID }, { referenceId: KEEP_ID, expect: { absent: true } }]) {
      const taken = await refusal(plan(makeArticle(), [addReference(page, options)]));
      expect(taken.code).toBe("reference_id_taken");
    }
  });

  it("refuses an added reference that fails identity, duplicates a source, or claims an unofficial legal host", async () => {
    expect((await refusal(plan(makeArticle(), [addReference()], verifierReturning("mismatch")))).code).toBe("identity_not_verified");
    const copy = { ...NEW_PAPER, doi: "10.1000/keep", url: "https://doi.org/10.1000/keep" };
    expect((await refusal(plan(makeArticle(), [addReference(copy)]))).code).toBe("duplicate_identifier");
    const statute = { type: "webpage", title: "Statute", url: "https://shop.example.com/statute", sourceType: "government_or_regulatory" };
    expect((await refusal(plan(makeArticle(), [addReference(statute)]))).code).toBe("not_official_legal_host");
    const official = { ...statute, url: "https://www.legislation.example.gov/statute" };
    expect((await plan(makeArticle(), [addReference(official)])).totals.referencesAdded).toBe(1);
  });

  it("replaces a reference with a new source and re-points every marker to the new deterministic id", async () => {
    const article = makeArticle();
    const verifyIdentity = verifierReturning("verified");
    const result = await plan(article, [replaceReference()], verifyIdentity);
    const after = result.articleAfter;
    expect(result.operations[0].cutover).toEqual({ from: OLD_ID, to: ADDED_ID, reason: "replacement" });
    expect(after.references).toEqual([{ id: ADDED_ID, ...NEW_PAPER }, article.references[1]]);
    expect(after.summary).toBe(article.summary.replace(`[cite:${OLD_ID}]`, `[cite:${ADDED_ID}]`));
    expect(after.dosage.routes[0].reference_ids).toEqual([ADDED_ID]);
    expect(after.editorial_review).toEqual(article.editorial_review);
    expect(result.referenceIdRemap).toEqual({ [OLD_ID]: ADDED_ID });
    expect(verifyIdentity.mock.calls[0][0]).toMatchObject({ id: ADDED_ID, doi: "10.1000/new.3" });
    expect(verifyRepairedReferences({ plan: result, article: after }).ok).toBe(true);

    const rerun = await plan(after, [replaceReference()], verifyIdentity);
    expect(rerun.operations[0]).toMatchObject({ status: "already_applied", resolvedReferenceId: ADDED_ID });
  });

  it("merges a replacement into an existing reference that already names the same source, collapsing markers", async () => {
    const article = makeArticle({ clusteredOnly: true });
    const keep = { ...NEW_PAPER, title: "Kept source", doi: "10.1000/keep", url: "https://doi.org/10.1000/keep" };
    const result = await plan(article, [replaceReference(keep)]);
    expect(result.operations[0].cutover).toEqual({ from: OLD_ID, to: KEEP_ID, merged: true });
    expect(result.articleAfter.references).toEqual([article.references[1]]);
    expect(result.articleAfter.summary).toBe(`Testdrug blocks NMDA receptors.[cite:${KEEP_ID}] It is sold online.[cite:${KEEP_ID}]`);
    expect(result.articleAfter.dosage.routes[0].reference_ids).toEqual([KEEP_ID]);
    expect(result.operations[0].changes).toEqual([{ field: "id", before: OLD_ID, after: KEEP_ID }]);
    expect(verifyRepairedReferences({ plan: result, article: result.articleAfter }).ok).toBe(true);
    expect((await plan(result.articleAfter, [replaceReference(keep)])).changed).toBe(false);
  });

  it("refuses a replacement whose identity fails, whose expectation is stale, or that would put literature in legality text", async () => {
    expect((await refusal(plan(makeArticle(), [replaceReference()], verifierReturning("dead")))).code).toBe("identity_not_verified");
    const stale = replaceReference(NEW_PAPER, { expect: { doi: "10.1000/other.9" } });
    expect((await refusal(plan(makeArticle(), [stale]))).code).toBe("expect_mismatch");
    const article = makeArticle();
    article.legality.countries.GB.notes = `Class B.[cite:${OLD_ID}]`;
    const verifyIdentity = verifierReturning("verified");
    expect((await refusal(plan(article, [replaceReference()], verifyIdentity))).code).toBe("legality_cites_non_government_source");
    expect(verifyIdentity).not.toHaveBeenCalled();
  });
});

describe("prose claim patches", () => {
  it("rewrites one unique claim and keeps every other string field strictly unchanged", async () => {
    const article = makeArticle();
    const op = proseClaim("summary", "Testdrug blocks NMDA receptors.", "Testdrug weakly blocks NMDA receptors.");
    const result = await plan(article, [op]);
    expect(result.articleAfter.summary).toBe(article.summary.replace("blocks", "weakly blocks"));
    expect(result.articleAfter.pharmacology).toEqual(article.pharmacology);
    expect(result.articleAfter.references).toEqual(article.references);
    expect(result.proseFieldsEdited).toEqual(["summary"]);
    expect(verifyRepairedReferences({ plan: result, article: result.articleAfter }).ok).toBe(true);

    const rerun = await plan(result.articleAfter, [op]);
    expect(rerun.changed).toBe(false);
    expect(rerun.operations[0].status).toBe("already_applied");

    const sneaky = { ...result.articleAfter, pharmacology: { ...article.pharmacology, pharmacokinetics: "Known." } };
    expect(() => assertProseInvariant(article, sneaky, { proseFields: ["summary"] })).toThrow(/prose_changed: pharmacology\.pharmacokinetics/);
  });

  it("adds a citation marker inside the expected text and treats a rerun as already applied", async () => {
    const op = proseClaim("pharmacology.pharmacokinetics", "Unknown.", `Unknown.[cite:${KEEP_ID}]`);
    const result = await plan(makeArticle(), [op]);
    expect(result.articleAfter.pharmacology.pharmacokinetics).toBe(`Unknown.[cite:${KEEP_ID}]`);
    expect((await plan(result.articleAfter, [op])).changed).toBe(false);
  });

  it.each([
    ["claim_not_found", proseClaim("summary", "Testdrug activates opioid receptors.", "Testdrug blocks opioid receptors.")],
    ["ambiguous_claim", proseClaim("summary", "s", "S")],
    ["field_not_string", proseClaim("pharmacology.binding_sites", "x", "y")],
    ["field_not_string", proseClaim("pharmacology.missing_field", "x", "y")],
    ["dangling_marker", proseClaim("pharmacology.pharmacokinetics", "Unknown.", "Unknown.[cite:doi-10-1000-missing]")],
    ["invalid_manifest", proseClaim("summary", "Testdrug blocks", "Testdrug — blocks")],
    ["invalid_manifest", proseClaim("references[0].title", "Testdrug", "Drug")],
    ["invalid_manifest", proseClaim("editorial_review.note", "cite", "Cite")],
    ["invalid_manifest", proseClaim("dosage.routes[0].reference_ids[0]", OLD_ID, KEEP_ID)],
    ["invalid_manifest", proseClaim("summary", "Testdrug", "Testdrug", {})],
    ["invalid_manifest", proseClaim("title", "Testdrug", "Otherdrug")],
    ["invalid_manifest", proseClaim("dosage.routes[0].route", "oral", "insufflated")],
    ["invalid_manifest", proseClaim("dosage.routes[0].dose_ranges.light.unit", "mg", "g")],
    ["invalid_manifest", proseClaim("legality.countries.GB.canonicalStatus", "prohibited", "legal")],
    ["invalid_manifest", proseClaim("chemistry.smiles", "C", "N")],
    ["ambiguous_patch_result", proseClaim("summary", "It is sold online.", "Testdrug blocks NMDA receptors.")],
  ])("refuses with %s", async (code, op) => {
    expect((await refusal(plan(makeArticle(), [op]))).code).toBe(code);
  });

  it("accepts prose patches on narrative dosage and legality fields", () => {
    for (const fieldPath of [
      "dosage.routes[0].notes",
      "dosage.plateau_dosing.notes",
      "legality.countries.GB.notes",
      "legality.countries.GB.instrument",
      "harm_potential.notes",
      "history_and_culture",
    ]) {
      expect(validateRepairManifest(manifestWith([proseClaim(fieldPath, "a", "b")])), fieldPath).toEqual([]);
    }
  });

  it("refuses a later patch that rewrites an earlier patch's text, so every passing plan reads back", async () => {
    const first = proseClaim("summary", "Testdrug blocks NMDA receptors.", "Testdrug weakly blocks NMDA receptors.");
    const second = proseClaim("summary", "weakly blocks", "partly blocks");
    const error = await refusal(plan(makeArticle(), [first, second]));
    expect(error.code).toBe("prose_patch_overwritten");
    expect(error.details).toMatchObject({ fieldPath: "summary", position: 1 });

    const disjoint = proseClaim("summary", "It is sold online.", "It is sold on websites.");
    const result = await plan(makeArticle(), [first, disjoint]);
    expect(verifyRepairedReferences({ plan: result, article: result.articleAfter }).ok).toBe(true);
  });

  it("refuses a prose patch that cites a reference removed in the same manifest", async () => {
    const article = makeArticle({ clusteredOnly: true });
    const remove = { slug: SLUG, action: "remove_reference", referenceId: OLD_ID, expect: { doi: "10.1000/wrong.1" } };
    const cite = proseClaim("pharmacology.pharmacokinetics", "Unknown.", `Unknown.[cite:${OLD_ID}]`);
    expect((await refusal(plan(article, [remove, cite]))).code).toBe("dangling_marker");
  });

  it("refuses a rewritten legality field that still cites a non-government source", async () => {
    const op = proseClaim("legality.countries.GB.notes", "Class B.", "Class B controlled drug.");
    expect((await refusal(plan(makeArticle(), [op]))).code).toBe("legality_cocited_non_government_source");
  });
});

describe("legacy citation pruning", () => {
  it("prunes only the named entries from citations and source_citations", async () => {
    const article = articleWithLegacy();
    const ops = [
      pruneLegacy("citations", { url: "https://shop.example.com/buy-testdrug" }),
      pruneLegacy("source_citations", { url: "https://forum.example.net/thread/1", name: "Dead forum" }),
    ];
    const result = await plan(article, ops);
    expect(result.articleAfter.citations).toEqual([article.citations[1]]);
    expect(result.articleAfter.source_citations).toEqual([article.source_citations[0]]);
    expect(result.articleAfter.references).toEqual(article.references);
    expect(result.articleAfter.summary).toBe(article.summary);
    expect(result.totals.legacyPruned).toBe(2);
    expect(verifyRepairedReferences({ plan: result, article: result.articleAfter }).ok).toBe(true);

    const rerun = await plan(result.articleAfter, ops);
    expect(rerun.changed).toBe(false);
    expect(rerun.operations.map((entry) => entry.status)).toEqual(["already_applied", "already_applied"]);
  });

  it("treats a name mismatch as absent and refuses any other change to a legacy list", async () => {
    const article = articleWithLegacy();
    const named = await plan(article, [pruneLegacy("citations", { url: "https://shop.example.com/buy-testdrug", name: "Other" })]);
    expect(named.changed).toBe(false);

    const removed = [article.citations[0]];
    const tampered = { ...article, citations: [{ ...article.citations[1], name: "Renamed" }] };
    expect(() => assertProseInvariant(article, tampered, { legacyRemovals: { citations: removed } })).toThrow(/prose_changed: citations/);
    expect(validateRepairManifest(manifestWith([pruneLegacy("references", { url: "https://example.org" })])))
      .toEqual([expect.stringContaining("operations[0].legacyField")]);
  });
});

const SHARED_ID = "example-gov-statute";
const STATUTE_ONE = "https://www.legislation.example.gov/statute/1";
const STATUTE_TWO = "https://www.legislation.example.gov/statute/2";
const SPLIT_ONE = "example-gov-statute-1";
const SPLIT_TWO = "example-gov-statute-2";
const SECTION_ONE = "Example statute, section 1";
const SECTION_TWO = "Example statute, section 2";

function statuteCopy(overrides = {}) {
  return referenceSchema.parse({
    id: SHARED_ID,
    type: "webpage",
    title: SECTION_ONE,
    authors: [],
    url: STATUTE_ONE,
    sourceType: "government_or_regulatory",
    quality: "high",
    ...overrides,
  });
}

function articleWithSharedId({ second = { title: SECTION_TWO, url: STATUTE_TWO }, legality = false } = {}) {
  const article = makeArticle();
  article.references.push(statuteCopy(), statuteCopy(second));
  article.pharmacology.pharmacokinetics = `Unknown.[cite:${SHARED_ID}][cite:${SHARED_ID}] Excreted unchanged.[cite:${SHARED_ID}] [cite:${KEEP_ID}]`;
  article.dosage.routes[0].reference_ids = [OLD_ID, SHARED_ID];
  if (legality) {
    article.legality.countries.GB = {
      status: "Controlled",
      canonicalStatus: "prohibited",
      notes: `Class B.[cite:${SHARED_ID}]`,
      instrument: "Example statute",
    };
  }
  return article;
}

function splitOp(resolutions, entries = [{ url: STATUTE_ONE, title: SECTION_ONE }, { url: STATUTE_TWO, title: SECTION_TWO }]) {
  return { slug: SLUG, action: "deduplicate_reference_id", referenceId: SHARED_ID, expect: { entries }, resolutions };
}

const SPLIT_BOTH = Object.freeze([{ action: "keep", newId: SPLIT_ONE }, { action: "keep", newId: SPLIT_TWO }]);

describe("duplicate reference id split", () => {
  it("gives each copy its own id, expands every marker in order, and converges on a rerun", async () => {
    const article = articleWithSharedId();
    const op = splitOp(SPLIT_BOTH);
    const result = await plan(article, [op]);
    const after = result.articleAfter;
    expect(after.pharmacology.pharmacokinetics).toBe(
      `Unknown.[cite:${SPLIT_ONE}][cite:${SPLIT_TWO}] Excreted unchanged.[cite:${SPLIT_ONE}][cite:${SPLIT_TWO}] [cite:${KEEP_ID}]`,
    );
    expect(after.dosage.routes[0].reference_ids).toEqual([OLD_ID, SPLIT_ONE, SPLIT_TWO]);
    expect(after.references).toEqual([
      article.references[0],
      article.references[1],
      { ...article.references[2], id: SPLIT_ONE },
      { ...article.references[3], id: SPLIT_TWO },
    ]);
    expect(after.summary).toBe(article.summary);
    expect(result.operations[0].markers).toEqual([
      { fieldPath: "pharmacology.pharmacokinetics", count: 3 },
      { fieldPath: "dosage.routes[0].reference_ids", count: 1 },
    ]);
    expect(result.deduplicatedReferenceIds).toEqual({ [SHARED_ID]: [SPLIT_ONE, SPLIT_TWO] });
    expect(result.referenceIdRemap).toEqual({});
    expect(result.totals).toMatchObject({ idsDeduplicated: 1, copiesDropped: 0, markersRepointed: 4 });
    expect(verifyRepairedReferences({ plan: result, article: after }).ok).toBe(true);

    const rerun = await plan(after, [op]);
    expect(rerun.changed).toBe(false);
    expect(rerun.operations[0]).toMatchObject({ status: "already_applied", resolvedReferenceId: SPLIT_ONE });
  });

  it("lets later operations in the manifest edit a kept copy by its new id and refuses the retired id", async () => {
    const retitle = {
      slug: SLUG,
      action: "update_metadata",
      referenceId: SPLIT_TWO,
      expect: { title: SECTION_TWO },
      patch: { title: "Example statute, section 2, as amended" },
    };
    const result = await plan(articleWithSharedId(), [splitOp(SPLIT_BOTH), retitle]);
    expect(result.articleAfter.references.find((reference) => reference.id === SPLIT_TWO).title).toBe(retitle.patch.title);
    expect(verifyRepairedReferences({ plan: result, article: result.articleAfter }).ok).toBe(true);

    const remove = { slug: SLUG, action: "remove_reference", referenceId: SPLIT_TWO, expect: { url: STATUTE_TWO } };
    const removed = await plan(articleWithSharedId(), [splitOp(SPLIT_BOTH), remove]);
    expect(removed.articleAfter.pharmacology.pharmacokinetics).toBe(
      `Unknown.[cite:${SPLIT_ONE}] Excreted unchanged.[cite:${SPLIT_ONE}] [cite:${KEEP_ID}]`,
    );
    expect(removed.deduplicatedReferenceIds).toEqual({ [SHARED_ID]: [SPLIT_ONE] });

    const throughOld = { ...retitle, referenceId: SHARED_ID };
    expect((await refusal(plan(articleWithSharedId(), [splitOp(SPLIT_BOTH), throughOld]))).code).toBe("deduplicated_reference_named");
    expect((await refusal(plan(articleWithSharedId(), [throughOld, splitOp(SPLIT_BOTH)]))).code).toBe("duplicate_reference_id");
  });

  it("drops an exact duplicate and collapses the adjacent markers it leaves behind", async () => {
    const article = articleWithSharedId({ second: { title: `${SECTION_ONE} (copy)` } });
    const entries = [{ url: STATUTE_ONE, title: SECTION_ONE }, { url: STATUTE_ONE, title: `${SECTION_ONE} (copy)` }];
    const drop = { action: "drop_duplicate", duplicateOf: 0 };
    const result = await plan(article, [splitOp([{ action: "keep", newId: SPLIT_ONE }, drop], entries)]);
    expect(result.articleAfter.pharmacology.pharmacokinetics).toBe(
      `Unknown.[cite:${SPLIT_ONE}] Excreted unchanged.[cite:${SPLIT_ONE}] [cite:${KEEP_ID}]`,
    );
    expect(result.articleAfter.references.slice(2)).toEqual([{ ...article.references[2], id: SPLIT_ONE }]);
    expect(result.totals).toMatchObject({ copiesDropped: 1, markersCollapsed: 1 });
    expect(verifyRepairedReferences({ plan: result, article: result.articleAfter }).ok).toBe(true);

    const retained = await plan(article, [splitOp([{ action: "keep" }, drop], entries)]);
    expect(retained.articleAfter.references.slice(2)).toEqual([article.references[2]]);
    expect(retained.articleAfter.pharmacology.pharmacokinetics).toBe(
      `Unknown.[cite:${SHARED_ID}] Excreted unchanged.[cite:${SHARED_ID}] [cite:${KEEP_ID}]`,
    );
    expect((await plan(retained.articleAfter, [splitOp([{ action: "keep" }, drop], entries)])).changed).toBe(false);
  });

  it("refuses a drop that names a different source, a stale plan, or a taken id", async () => {
    const drop = splitOp([{ action: "keep", newId: SPLIT_ONE }, { action: "drop_duplicate", duplicateOf: 0, justification: "same law" }]);
    expect((await refusal(plan(articleWithSharedId(), [drop]))).code).toBe("drop_not_duplicate");

    const staleCount = splitOp(
      [...SPLIT_BOTH, { action: "keep", newId: "example-gov-statute-3" }],
      [{ url: STATUTE_ONE, title: SECTION_ONE }, { url: STATUTE_TWO, title: SECTION_TWO }, { url: STATUTE_TWO, title: SECTION_TWO }],
    );
    expect((await refusal(plan(articleWithSharedId(), [staleCount]))).code).toBe("expect_mismatch");
    const staleUrl = splitOp(SPLIT_BOTH, [{ url: STATUTE_ONE, title: SECTION_ONE }, { url: STATUTE_ONE, title: SECTION_TWO }]);
    expect((await refusal(plan(articleWithSharedId(), [staleUrl]))).code).toBe("expect_mismatch");

    const taken = splitOp([{ action: "keep", newId: KEEP_ID }, SPLIT_BOTH[1]]);
    expect((await refusal(plan(articleWithSharedId(), [taken]))).code).toBe("reference_id_taken");
    const dangling = articleWithSharedId();
    dangling.dosage.routes[0].reference_ids.push(SPLIT_ONE);
    expect((await refusal(plan(dangling, [splitOp(SPLIT_BOTH)]))).code).toBe("reference_id_taken");

    const sameSource = articleWithSharedId({ second: { title: SECTION_TWO } });
    const entries = [{ url: STATUTE_ONE, title: SECTION_ONE }, { url: STATUTE_ONE, title: SECTION_TWO }];
    expect((await refusal(plan(sameSource, [splitOp(SPLIT_BOTH, entries)]))).code).toBe("duplicate_identifier");
  });

  it.each([
    ["two copies keeping the shared id", [{ action: "keep" }, { action: "keep" }]],
    ["a resolution count that differs from the entries", [{ action: "keep", newId: SPLIT_ONE }]],
    ["no kept copy", [{ action: "drop_duplicate", duplicateOf: 1 }, { action: "drop_duplicate", duplicateOf: 0 }]],
    ["a drop pointing at another drop", [{ action: "keep", newId: SPLIT_ONE }, { action: "drop_duplicate", duplicateOf: 1 }]],
    ["an invalid new id", [{ action: "keep", newId: "bad id" }, SPLIT_BOTH[1]]],
    ["a non-government sourceType", [{ action: "keep", newId: SPLIT_ONE, patch: { sourceType: "primary_literature" } }, SPLIT_BOTH[1]]],
    ["a patch field the entry does not expect", [{ action: "keep", newId: SPLIT_ONE, patch: { sourceType: "government_or_regulatory" } }, SPLIT_BOTH[1]]],
    ["a patch field outside url, title, and sourceType", [{ action: "keep", newId: SPLIT_ONE, patch: { doi: "10.1000/x" } }, SPLIT_BOTH[1]]],
  ])("rejects a manifest with %s", (_label, resolutions) => {
    expect(validateRepairManifest(manifestWith([splitOp(resolutions)])).length).toBeGreaterThan(0);
  });

  it("rejects keeping an over-long shared id without a new id", () => {
    const op = { ...splitOp([{ action: "keep" }, { action: "drop_duplicate", duplicateOf: 0 }]), referenceId: LAW_ID };
    expect(validateRepairManifest(manifestWith([op]))).toEqual([expect.stringContaining("resolutions[0].newId")]);
  });

  it("holds every kept copy cited in legality text to an official host and a government source type", async () => {
    const result = await plan(articleWithSharedId({ legality: true }), [splitOp(SPLIT_BOTH)]);
    expect(result.articleAfter.legality.countries.GB.notes).toBe(`Class B.[cite:${SPLIT_ONE}][cite:${SPLIT_TWO}]`);

    const shop = articleWithSharedId({ legality: true, second: { title: SECTION_TWO, url: "https://shop.example.com/statute" } });
    const shopEntries = [{ url: STATUTE_ONE, title: SECTION_ONE }, { url: "https://shop.example.com/statute", title: SECTION_TWO }];
    expect((await refusal(plan(shop, [splitOp(SPLIT_BOTH, shopEntries)]))).code).toBe("not_official_legal_host");

    const untyped = articleWithSharedId({ legality: true, second: { title: SECTION_TWO, url: STATUTE_TWO, sourceType: "unknown" } });
    expect((await refusal(plan(untyped, [splitOp(SPLIT_BOTH)]))).code).toBe("legality_cites_non_government_source");
    const promoted = splitOp(
      [SPLIT_BOTH[0], { ...SPLIT_BOTH[1], patch: { sourceType: "government_or_regulatory" } }],
      [{ url: STATUTE_ONE, title: SECTION_ONE }, { url: STATUTE_TWO, title: SECTION_TWO, sourceType: "unknown" }],
    );
    const fixed = await plan(untyped, [promoted]);
    expect(fixed.articleAfter.references.find((reference) => reference.id === SPLIT_TWO).sourceType).toBe("government_or_regulatory");
    expect(verifyRepairedReferences({ plan: fixed, article: fixed.articleAfter }).ok).toBe(true);
  });

  it("flags a stored article whose markers or kept copies differ from the plan", async () => {
    const result = await plan(articleWithSharedId(), [splitOp(SPLIT_BOTH)]);
    const stored = structuredClone(result.articleAfter);
    stored.pharmacology.pharmacokinetics = stored.pharmacology.pharmacokinetics.replace(`[cite:${SPLIT_TWO}]`, "");
    stored.references.push({ ...stored.references.at(-1), id: SHARED_ID });
    const check = verifyRepairedReferences({ plan: result, article: stored });
    expect(check.ok).toBe(false);
    expect(check.checks[0].detail).toContain(`1 references under ${SHARED_ID}`);
    expect(check.checks[0].detail).toContain(`${SPLIT_TWO} cited`);
  });
});

describe("dangling and empty legacy entries", () => {
  it("prunes an empty legacy citation only when its empty name is stated", async () => {
    const article = articleWithLegacy();
    article.citations.unshift({ name: "", url: "" });
    const op = pruneLegacy("citations", { url: "", name: "" });
    const result = await plan(article, [op]);
    expect(result.articleAfter.citations).toEqual(article.citations.slice(1));
    expect(verifyRepairedReferences({ plan: result, article: result.articleAfter }).ok).toBe(true);
    expect((await plan(result.articleAfter, [op])).changed).toBe(false);
    expect(validateRepairManifest(manifestWith([pruneLegacy("citations", { url: "" })])))
      .toEqual([expect.stringContaining("operations[0].expect.name")]);
  });

  it("resolves a dangling reference_ids entry by adding the missing source under that id", async () => {
    const article = makeArticle();
    article.dosage.routes[0].reference_ids = [OLD_ID, "pihkal-shulgin-1991"];
    const book = { type: "book", title: "PiHKAL: A Chemical Love Story", authors: ["Alexander Shulgin", "Ann Shulgin"], year: 1991, isbn: "0963009605" };
    const result = await plan(article, [addReference(book, { referenceId: "pihkal-shulgin-1991", expect: { absent: true } })]);
    expect(result.articleAfter.references.at(-1)).toMatchObject({ id: "pihkal-shulgin-1991", isbn: "0963009605" });
    expect(result.articleAfter.dosage.routes[0].reference_ids).toEqual(article.dosage.routes[0].reference_ids);
  });
});

const TARGET_ENV = Object.freeze({
  DATA_BACKEND: "postgres",
  TARGET_POSTGRES_URL: "postgresql://localhost/test-deployment",
  DATA_ADMIN_KEY: "test-token",
  DATA_ADMIN_TOKEN_ARTICLE_REVALIDATE: "test-revalidate-token",
});

const WRITE_ARGS = Object.freeze([
  "--slug",
  SLUG,
  "--manifest-file",
  "manifest.json",
  "--write",
  "--confirm-reference-repair",
  "--confirm-write=repair-article-references",
  "--expected-deployment=localhost/test-deployment",
  "--revalidate-url=https://editor.example.com",
]);

function commandFixture(operations = [REPLACE]) {
  const dir = mkdtempSync(join(tmpdir(), "repair-references-"));
  writeFileSync(join(dir, "manifest.json"), JSON.stringify(manifestWith(operations)));
  writeFileSync(join(dir, "article.json"), JSON.stringify(makeArticle()));
  return dir;
}

function fakeClient({ mutation, article = makeArticle() } = {}) {
  return {
    query: vi.fn(async () => ({ article: structuredClone(article), baseHash: "base-hash-1" })),
    mutation: vi.fn(mutation ?? (async (_reference, args) => ({
      revisionId: "revision-1",
      article: args.article,
      baseHash: "base-hash-2",
      changeId: args.changeId,
    }))),
  };
}

function okFetch() {
  return vi.fn(async () => new Response(JSON.stringify({ ok: true, revalidated: [`/${SLUG}`] }), { status: 200 }));
}

describe("reference repair command", () => {
  it("refuses --write while the data write freeze is on, before any read or lookup", async () => {
    const dir = commandFixture();
    const client = fakeClient();
    const verifyIdentity = verifierReturning("verified");
    const fetchImpl = okFetch();
    await expect(main([...WRITE_ARGS], {
      env: { ...TARGET_ENV, DATA_WRITES_FROZEN: "1" },
      startDir: dir,
      createClient: () => client,
      verifyIdentity,
      fetchImpl,
      log: () => {},
    })).rejects.toThrow(/Data writes are frozen/);
    expect(client.query).not.toHaveBeenCalled();
    expect(client.mutation).not.toHaveBeenCalled();
    expect(verifyIdentity).not.toHaveBeenCalled();
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("refuses --write without the dedicated revalidation token, before any read or write", async () => {
    const dir = commandFixture();
    const client = fakeClient();
    const fetchImpl = okFetch();
    const { DATA_ADMIN_TOKEN_ARTICLE_REVALIDATE: _revalidate, ...legacyOnly } = TARGET_ENV;
    await expect(main([...WRITE_ARGS], {
      env: legacyOnly,
      startDir: dir,
      createClient: () => client,
      verifyIdentity: verifierReturning("verified"),
      fetchImpl,
      log: () => {},
    })).rejects.toThrow(/DATA_ADMIN_TOKEN_ARTICLE_REVALIDATE$/);
    expect(client.query).not.toHaveBeenCalled();
    expect(client.mutation).not.toHaveBeenCalled();
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("refuses --write against a saved article file", async () => {
    const dir = commandFixture();
    await expect(main([...WRITE_ARGS, "--article-file", "article.json"], {
      env: { ...TARGET_ENV },
      startDir: dir,
      verifyIdentity: verifierReturning("verified"),
      log: () => {},
    })).rejects.toThrow(/never valid with --write/);
  });

  it("publishes against the loaded revision and writes a receipt next to the manifest", async () => {
    const dir = commandFixture();
    const client = fakeClient();
    const fetchImpl = okFetch();
    await main([...WRITE_ARGS], {
      env: { ...TARGET_ENV },
      startDir: dir,
      createClient: () => client,
      verifyIdentity: verifierReturning("verified"),
      fetchImpl,
      log: () => {},
      warn: () => {},
    });
    expect(fetchImpl.mock.calls[0][1].headers.Authorization).toBe("Bearer test-revalidate-token");
    expect(client.query).toHaveBeenCalledWith(expect.anything(), { apiKey: "test-token", slug: SLUG });
    expect(client.mutation).toHaveBeenCalledTimes(1);
    const args = client.mutation.mock.calls[0][1];
    expect(args).toMatchObject({ apiKey: "test-token", action: "publish", slug: SLUG, baseHash: "base-hash-1" });
    expect(args.changeId).toMatch(/^reference-repair:[0-9a-f]{48}$/);
    expect(args.article.summary).toContain(`[cite:${NEW_ID}]`);
    const receipt = JSON.parse(readFileSync(join(dir, `manifest.${SLUG}.receipt.json`), "utf8"));
    expect(receipt).toMatchObject({ slug: SLUG, baseHash: "base-hash-1", revisionId: "revision-1", referenceIdRemap: { [OLD_ID]: NEW_ID } });
  });

  it("publishes prose and legacy operations with a receipt that names each field", async () => {
    const dir = commandFixture([
      proseClaim("summary", "Testdrug blocks NMDA receptors.", "Testdrug weakly blocks NMDA receptors."),
      pruneLegacy("citations", { url: "https://shop.example.com/buy-testdrug" }),
    ]);
    const client = fakeClient({ article: articleWithLegacy() });
    await main([...WRITE_ARGS], {
      env: { ...TARGET_ENV },
      startDir: dir,
      createClient: () => client,
      verifyIdentity: verifierReturning("verified"),
      fetchImpl: okFetch(),
      log: () => {},
      warn: () => {},
    });
    const args = client.mutation.mock.calls[0][1];
    expect(args.summary).toBe("Reference repair (patch prose claim, prune legacy citation): summary; citations https://shop.example.com/buy-testdrug");
    expect(args.article.citations).toEqual([{ name: "Example review", url: "https://example.org/review" }]);
    const receipt = JSON.parse(readFileSync(join(dir, `manifest.${SLUG}.receipt.json`), "utf8"));
    expect(receipt.storedCheck.ok).toBe(true);
    expect(receipt.operations.map((entry) => entry.fieldPath ?? entry.legacyField)).toEqual(["summary", "citations"]);
    expect(receipt.proseFieldsEdited).toEqual(["summary"]);
  });

  it("publishes a duplicate id split with a receipt that maps the old id to every kept id", async () => {
    const dir = commandFixture([splitOp(SPLIT_BOTH)]);
    const client = fakeClient({ article: articleWithSharedId({ legality: true }) });
    await main([...WRITE_ARGS], {
      env: { ...TARGET_ENV },
      startDir: dir,
      createClient: () => client,
      verifyIdentity: verifierReturning("verified"),
      fetchImpl: okFetch(),
      log: () => {},
      warn: () => {},
    });
    const args = client.mutation.mock.calls[0][1];
    expect(args.summary).toBe(`Reference repair (deduplicate reference id): ${SHARED_ID} to ${SPLIT_ONE}, ${SPLIT_TWO}`);
    const receipt = JSON.parse(readFileSync(join(dir, `manifest.${SLUG}.receipt.json`), "utf8"));
    expect(receipt.deduplicatedReferenceIds).toEqual({ [SHARED_ID]: [SPLIT_ONE, SPLIT_TWO] });
    expect(receipt.storedCheck).toMatchObject({ ok: true, checks: [{ referenceId: SHARED_ID, ok: true }] });
    expect(receipt.operations[0].split).toEqual({ from: SHARED_ID, to: [SPLIT_ONE, SPLIT_TWO], dropped: 0 });
  });

  it("surfaces a concurrent edit as a failed write with no receipt", async () => {
    const dir = commandFixture();
    const client = fakeClient({
      mutation: async () => {
        throw new Error("Published content changed. Your draft is preserved; reload and reconcile before trying again.");
      },
    });
    await expect(main([...WRITE_ARGS], {
      env: { ...TARGET_ENV },
      startDir: dir,
      createClient: () => client,
      verifyIdentity: verifierReturning("verified"),
      fetchImpl: okFetch(),
      log: () => {},
    })).rejects.toThrow(/Published content changed/);
    expect(existsSync(join(dir, `manifest.${SLUG}.receipt.json`))).toBe(false);
  });
});
