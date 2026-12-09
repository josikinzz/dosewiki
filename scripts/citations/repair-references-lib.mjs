import {
  deterministicReferenceId,
  getReferenceIdentityKeys,
  haveCompatibleReferenceIdentity,
  normalizeDoi,
  normalizePmid,
  referenceIdentitiesOverlap,
} from "../../lib/citations/referenceIdentity.mjs";
import { referenceCarriesIdentifier } from "../../lib/citations/referenceIdentityVerification.mjs";
import { createHash } from "node:crypto";

import { validateArticleChange } from "../../server/lib/articleLifecycleValidation.ts";
import { REFERENCE_ID_PATTERN, normalizeIncomingReference } from "../../server/lib/articleReferenceWrites.ts";
import { officialLegalLinkHost } from "./official-legal-hosts.mjs";

export const REFERENCE_PATCH_FIELDS = Object.freeze([
  "type",
  "template",
  "title",
  "authors",
  "year",
  "date",
  "containerTitle",
  "siteName",
  "publisher",
  "volume",
  "issue",
  "pages",
  "articleNumber",
  "chapter",
  "edition",
  "series",
  "location",
  "institution",
  "language",
  "doi",
  "pmid",
  "isbn",
  "url",
  "archiveUrl",
  "archiveDate",
  "accessedAt",
  "sourceType",
  "quality",
  "discoverySource",
  "access",
  "apaText",
]);

export const REPAIR_ACTION_FIELDS = Object.freeze({
  replace_identifier: Object.freeze(["doi", "pmid", "url"]),
  update_metadata: Object.freeze([
    "title",
    "authors",
    "containerTitle",
    "year",
    "date",
    "volume",
    "issue",
    "pages",
    "type",
    "sourceType",
  ]),
  update_url: Object.freeze(["url", "archiveUrl", "archiveDate", "sourceType"]),
  remove_reference: Object.freeze([]),
  add_reference: REFERENCE_PATCH_FIELDS,
  replace_reference: REFERENCE_PATCH_FIELDS,
  patch_prose_claim: Object.freeze(["text"]),
  prune_legacy_citation: Object.freeze([]),
  deduplicate_reference_id: Object.freeze(["url", "title", "sourceType"]),
});

export const DEDUPLICATE_RESOLUTIONS = Object.freeze(["keep", "drop_duplicate"]);

export const REPAIR_EXPECT_FIELDS = Object.freeze([
  ...new Set([
    ...REPAIR_ACTION_FIELDS.replace_identifier,
    ...REPAIR_ACTION_FIELDS.update_metadata,
    ...REPAIR_ACTION_FIELDS.update_url,
    "isbn",
  ]),
]);

export const LEGACY_CITATION_FIELDS = Object.freeze(["citations", "source_citations"]);

const REFERENCE_TYPES = new Set([
  "journal_article",
  "book",
  "book_chapter",
  "webpage",
  "database_entry",
  "report",
  "unknown",
]);

const SLUG_PATTERN = /^[a-z0-9][a-z0-9-]*$/;
const CITE_TOKEN_PATTERN = /\[cite:([A-Za-z0-9][A-Za-z0-9._:-]*)\]/g;
const CITATION_NEEDED_TOKEN = "[citation-needed]";
const MARKER_SKIPPED_ROOTS = new Set(["references", "editorial_review", "section_gaps"]);
const PROSE_PATCH_BLOCKED_ROOTS = new Set([...MARKER_SKIPPED_ROOTS, "id", "slug", ...LEGACY_CITATION_FIELDS]);
const PROSE_PATCH_BLOCKED_TOP_LEVEL = new Set(["title", "priority", "index_categories"]);
const PROSE_PATCH_STRUCTURED_SEGMENTS = new Set([
  "route",
  "unit",
  "units",
  "min",
  "max",
  "value",
  "dose_ranges",
  "canonicalStatus",
  "smiles",
  "inchi_key",
  "cas_number",
  "molecular_formula",
  "molecular_weight",
]);
const FIELD_PATH_PATTERN = /^[^.[\]]+(?:\.[^.[\]]+|\[\d+\])*$/;
const FIELD_PATH_SEGMENT = /\[(\d+)\]|\.?([^.[\]]+)/g;
const EM_DASH = "—";
const MERGEABLE_ACTIONS = new Set(["replace_identifier", "replace_reference"]);
const REFERENCE_FREE_ACTIONS = new Set(["patch_prose_claim", "prune_legacy_citation"]);
const DOI_URL_PATTERN = /^https?:\/\/(?:dx\.)?doi\.org\//i;
const LEGALITY_CITATION_FIELD = /^legality\.countries\..+\.(status|notes|instrument)$/;
const LEGAL_SOURCE_TYPE = "government_or_regulatory";
const LEGALITY_TEXT_FIELDS = Object.freeze(["status", "notes", "instrument"]);
const REFERENCE_ID_MAX_LENGTH = 128;
const REFERENCE_ID_HASH_LENGTH = 10;
const REFERENCE_ID_SUFFIX_ROOM = 6;
const IDENTIFIER_NORMALIZERS = Object.freeze({ doi: normalizeDoi, pmid: normalizePmid });
const PUBMED_HOSTS = new Set(["pubmed.ncbi.nlm.nih.gov", "www.ncbi.nlm.nih.gov", "ncbi.nlm.nih.gov"]);
const PUBLIC_API_ONLY_FIELDS = Object.freeze([
  "reagent_testing_normalized",
  "molecule",
  "url",
  "available_languages",
  "publicRevision",
  "expert_reviewed",
]);

export class RepairRefusal extends Error {
  constructor(code, message, details = {}) {
    super(`${code}: ${message}`);
    this.name = "RepairRefusal";
    this.code = code;
    this.details = details;
  }
}

function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function nonEmptyString(value) {
  return typeof value === "string" && value.trim().length > 0;
}

function canonicalize(value) {
  if (value === undefined) return null;
  if (Array.isArray(value)) return value.map(canonicalize);
  if (isRecord(value)) {
    return Object.fromEntries(
      Object.keys(value)
        .filter((key) => value[key] !== undefined)
        .sort()
        .map((key) => [key, canonicalize(value[key])]),
    );
  }
  return value;
}

export function sameValue(left, right) {
  return JSON.stringify(canonicalize(left)) === JSON.stringify(canonicalize(right));
}

export function sameFieldValue(field, left, right) {
  const normalize = IDENTIFIER_NORMALIZERS[field];
  if (normalize) {
    const leftIdentifier = normalize(left);
    if (leftIdentifier && leftIdentifier === normalize(right)) return true;
  }
  return sameValue(left, right);
}

function render(value) {
  return value === undefined ? "null" : JSON.stringify(value);
}

function isHttpUrl(value) {
  try {
    const parsed = new URL(value);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

function identifierLinkKind(value) {
  if (typeof value !== "string" || !isHttpUrl(value)) return null;
  if (DOI_URL_PATTERN.test(value)) return normalizeDoi(value) ? "doi" : null;
  return PUBMED_HOSTS.has(new URL(value).hostname.toLowerCase()) && normalizePmid(value) ? "pmid" : null;
}

function isCompanionLinkFor(patch) {
  const doi = typeof patch.doi === "string" ? patch.doi : "";
  const pmid = typeof patch.pmid === "string" ? patch.pmid : "";
  if (doi && DOI_URL_PATTERN.test(patch.url)) {
    return patch.url.replace(DOI_URL_PATTERN, "").toLowerCase() === doi.toLowerCase();
  }
  return Boolean(pmid) && patch.url.replace(/\/$/, "") === `https://pubmed.ncbi.nlm.nih.gov/${pmid}`;
}

function identifierPatch(patch) {
  return Object.fromEntries(Object.entries(patch).filter(([field]) => Object.hasOwn(IDENTIFIER_NORMALIZERS, field)));
}

function validatePatchValue(action, field, value) {
  if (field === "sourceType") {
    return value === LEGAL_SOURCE_TYPE
      ? null
      : `may only be set to ${LEGAL_SOURCE_TYPE}, and only for a link on an official legal host`;
  }
  if (action === "replace_identifier") {
    if (field === "url") {
      return identifierLinkKind(value)
        ? null
        : "must be a doi.org or PubMed link to the patched identifier; change any other link with update_url";
    }
    if (value === null) return null;
    if (field === "doi") {
      return typeof value === "string" && value.trim() === value && normalizeDoi(value) === value.toLowerCase()
        ? null
        : "must be a bare DOI such as 10.1000/xyz, or null to remove it";
    }
    return typeof value === "string" && normalizePmid(value) === value
      ? null
      : "must be a PMID of 5 to 10 digits as a string, or null to remove it";
  }
  if (action === "update_metadata") {
    if (field === "title") return nonEmptyString(value) ? null : "must be a non-empty string";
    if (field === "authors") {
      return Array.isArray(value) && value.every(nonEmptyString) ? null : "must be an array of non-empty strings";
    }
    if (field === "year") {
      return value === null || typeof value === "string" || Number.isInteger(value)
        ? null
        : "must be an integer, a string, or null";
    }
    if (field === "type") return REFERENCE_TYPES.has(value) ? null : `must be one of ${[...REFERENCE_TYPES].join(", ")}`;
    return value === null || typeof value === "string" ? null : "must be a string or null";
  }
  if (field === "url") return typeof value === "string" && isHttpUrl(value) ? null : "must be an http(s) URL";
  if (field === "archiveUrl") return value === null || (typeof value === "string" && isHttpUrl(value)) ? null : "must be an http(s) URL or null";
  return value === null || nonEmptyString(value) ? null : "must be a non-empty string or null";
}

export function parseFieldPath(fieldPath) {
  if (typeof fieldPath !== "string" || !FIELD_PATH_PATTERN.test(fieldPath)) return null;
  return Array.from(fieldPath.matchAll(FIELD_PATH_SEGMENT), (match) => (
    match[1] !== undefined ? Number(match[1]) : match[2]
  ));
}

function formatFieldPath(segments) {
  return segments
    .map((segment, position) => (typeof segment === "number" ? `[${segment}]` : position === 0 ? segment : `.${segment}`))
    .join("");
}

function readFieldPath(value, segments) {
  let current = value;
  for (const segment of segments) {
    if (typeof segment === "number" ? !Array.isArray(current) : !isRecord(current)) return undefined;
    if (!Object.hasOwn(current, segment)) return undefined;
    current = current[segment];
  }
  return current;
}

function writeFieldPath(value, segments, next) {
  if (segments.length === 0) return next;
  const [head, ...rest] = segments;
  const copy = Array.isArray(value) ? value.slice() : { ...value };
  copy[head] = writeFieldPath(value[head], rest, next);
  return copy;
}

function occurrences(text, needle) {
  const hits = [];
  if (!needle) return hits;
  for (let start = text.indexOf(needle); start !== -1; start = text.indexOf(needle, start + 1)) hits.push(start);
  return hits;
}

function proseClaimCheck(stored, before, after) {
  if (typeof stored !== "string") return { ok: false, detail: "field missing" };
  const hits = occurrences(stored, after);
  const leftovers = occurrences(stored, before).filter((start) => (
    hits.length !== 1 || start < hits[0] || start + before.length > hits[0] + after.length
  ));
  if (hits.length !== 1) return { ok: false, detail: `patched text appears ${hits.length} time(s)` };
  if (leftovers.length > 0) return { ok: false, detail: "expected text still present" };
  return { ok: true, detail: "matches plan" };
}

function exactTextObject(value, path, fail, { allowEmDash = true } = {}) {
  if (!isRecord(value)) {
    fail(path, "must be an object holding text");
    return null;
  }
  for (const key of Object.keys(value)) if (key !== "text") fail(`${path}.${key}`, "is not allowed; only text");
  if (!nonEmptyString(value.text)) {
    fail(`${path}.text`, "must be a non-empty string");
    return null;
  }
  if (!allowEmDash && value.text.includes(EM_DASH)) fail(`${path}.text`, "must not contain an em dash (U+2014)");
  return value.text;
}

function validateProseClaimOperation(op, path, fail) {
  if (op.referenceId !== undefined) fail(`${path}.referenceId`, "is not used by patch_prose_claim");
  const segments = parseFieldPath(op.fieldPath);
  if (!segments) {
    fail(`${path}.fieldPath`, "must be a dotted or bracketed article field path such as pharmacology.mechanism_of_action");
  } else if (typeof segments[0] !== "string" || PROSE_PATCH_BLOCKED_ROOTS.has(segments[0])) {
    fail(`${path}.fieldPath`, `may not target ${[...PROSE_PATCH_BLOCKED_ROOTS].join(", ")}`);
  } else if (segments.includes("reference_ids")) {
    fail(`${path}.fieldPath`, "may not target a reference_ids list; use replace_reference or remove_reference");
  } else if (
    (segments.length === 1 && PROSE_PATCH_BLOCKED_TOP_LEVEL.has(segments[0]))
    || segments.some((segment) => PROSE_PATCH_STRUCTURED_SEGMENTS.has(segment))
  ) {
    fail(
      `${path}.fieldPath`,
      `names a structured field, not prose; patch_prose_claim may not edit ${[...PROSE_PATCH_BLOCKED_TOP_LEVEL].join(", ")} `
        + `or any path through ${[...PROSE_PATCH_STRUCTURED_SEGMENTS].join(", ")}`,
    );
  }
  const expected = exactTextObject(op.expect, `${path}.expect`, fail);
  const replacement = exactTextObject(op.patch, `${path}.patch`, fail, { allowEmDash: false });
  if (expected !== null && replacement !== null && expected === replacement) {
    fail(`${path}.patch.text`, "must differ from expect.text");
  }
}

function validateLegacyPruneOperation(op, path, fail) {
  if (op.referenceId !== undefined) fail(`${path}.referenceId`, "is not used by prune_legacy_citation");
  if (op.patch !== undefined) fail(`${path}.patch`, "is not allowed for prune_legacy_citation");
  if (!LEGACY_CITATION_FIELDS.includes(op.legacyField)) {
    fail(`${path}.legacyField`, `must be one of ${LEGACY_CITATION_FIELDS.join(", ")}`);
  }
  if (!isRecord(op.expect)) {
    fail(`${path}.expect`, "must name the legacy entry url, and optionally its name");
    return;
  }
  for (const key of Object.keys(op.expect)) if (key !== "url" && key !== "name") fail(`${path}.expect.${key}`, "is not allowed; only url and name");
  if (typeof op.expect.url !== "string") fail(`${path}.expect.url`, "must be the exact url of the legacy entry");
  if (op.expect.name !== undefined && typeof op.expect.name !== "string") fail(`${path}.expect.name`, "must be a string when present");
  if (op.expect.url === "" && typeof op.expect.name !== "string") {
    fail(`${path}.expect.name`, "is required when expect.url is empty, so an empty legacy entry is named exactly");
  }
}

function validateDeduplicateEntries(op, path, fail) {
  if (!isRecord(op.expect) || Object.keys(op.expect).some((key) => key !== "entries")) {
    fail(`${path}.expect`, "must be exactly {\"entries\": [...]} naming every live copy in order");
    return null;
  }
  const { entries } = op.expect;
  if (!Array.isArray(entries) || entries.length < 2) {
    fail(`${path}.expect.entries`, "must list every live copy of the duplicated id, at least two");
    return null;
  }
  entries.forEach((entry, index) => {
    const entryPath = `${path}.expect.entries[${index}]`;
    if (!isRecord(entry)) {
      fail(entryPath, "must be an object");
      return;
    }
    for (const field of Object.keys(entry)) {
      if (!REPAIR_EXPECT_FIELDS.includes(field)) fail(`${entryPath}.${field}`, "is not a checkable reference field");
    }
    if (!Object.hasOwn(entry, "url") || (entry.url !== null && typeof entry.url !== "string")) {
      fail(`${entryPath}.url`, "must state the copy's live url, or null when it has none");
    }
    if (typeof entry.title !== "string") fail(`${entryPath}.title`, "must state the copy's live title");
  });
  return entries;
}

function validateKeepResolution(resolution, entry, op, resolutionPath, entryPath, fail) {
  for (const key of Object.keys(resolution)) {
    if (!["action", "newId", "patch"].includes(key)) fail(`${resolutionPath}.${key}`, "is not allowed on keep; only newId and patch");
  }
  if (resolution.newId !== undefined) {
    if (!nonEmptyString(resolution.newId) || !REFERENCE_ID_PATTERN.test(resolution.newId)) {
      fail(`${resolutionPath}.newId`, "must fit the reference id pattern (at most 128 letters, digits, ., _, :, -)");
    }
  } else if (nonEmptyString(op.referenceId) && !REFERENCE_ID_PATTERN.test(op.referenceId)) {
    fail(`${resolutionPath}.newId`, "is required because the duplicated id does not fit the reference id pattern");
  }
  if (resolution.patch === undefined) return;
  if (!isRecord(resolution.patch) || Object.keys(resolution.patch).length === 0) {
    fail(`${resolutionPath}.patch`, "must change at least one field when present");
    return;
  }
  const allowed = REPAIR_ACTION_FIELDS.deduplicate_reference_id;
  for (const [field, value] of Object.entries(resolution.patch)) {
    if (!allowed.includes(field)) {
      fail(`${resolutionPath}.patch.${field}`, `a kept copy may change only ${allowed.join(", ")}`);
      continue;
    }
    if (isRecord(entry) && !Object.hasOwn(entry, field)) fail(`${entryPath}.${field}`, "must state the live value the patch replaces");
    if (field === "sourceType") {
      const problem = validatePatchValue("update_url", field, value);
      if (problem) fail(`${resolutionPath}.patch.${field}`, problem);
    } else if (field === "url") {
      if (typeof value !== "string" || !isHttpUrl(value)) fail(`${resolutionPath}.patch.url`, "must be an http(s) URL");
    } else if (!nonEmptyString(value) || value !== value.trim()) {
      fail(`${resolutionPath}.patch.title`, "must be a non-empty string without surrounding whitespace");
    } else if (value.includes(EM_DASH)) {
      fail(`${resolutionPath}.patch.title`, "must not contain an em dash (U+2014)");
    }
  }
}

function validateDropResolution(resolution, resolutions, resolutionPath, fail) {
  for (const key of Object.keys(resolution)) {
    if (!["action", "duplicateOf", "justification"].includes(key)) {
      fail(`${resolutionPath}.${key}`, "is not allowed on drop_duplicate; only duplicateOf and justification");
    }
  }
  const target = resolutions[resolution.duplicateOf];
  if (!Number.isInteger(resolution.duplicateOf) || !isRecord(target) || target.action !== "keep") {
    fail(`${resolutionPath}.duplicateOf`, "must be the index of a kept copy in this operation");
  }
  if (resolution.justification !== undefined && !nonEmptyString(resolution.justification)) {
    fail(`${resolutionPath}.justification`, "must be a non-empty string when present");
  }
}

function validateDeduplicateOperation(op, path, fail) {
  if (!nonEmptyString(op.referenceId)) fail(`${path}.referenceId`, "must name the duplicated reference id");
  if (op.patch !== undefined) fail(`${path}.patch`, "is not allowed; give each copy's patch in resolutions");
  const entries = validateDeduplicateEntries(op, path, fail);
  if (!Array.isArray(op.resolutions)) {
    fail(`${path}.resolutions`, "must give one keep or drop_duplicate resolution per expected entry");
    return;
  }
  if (entries && op.resolutions.length !== entries.length) {
    fail(`${path}.resolutions`, `must hold ${entries.length} resolutions, one per expected entry`);
  }
  const finalIds = [];
  op.resolutions.forEach((resolution, index) => {
    const resolutionPath = `${path}.resolutions[${index}]`;
    if (!isRecord(resolution) || !DEDUPLICATE_RESOLUTIONS.includes(resolution.action)) {
      fail(`${resolutionPath}.action`, `must be one of ${DEDUPLICATE_RESOLUTIONS.join(", ")}`);
      return;
    }
    if (resolution.action === "keep") {
      validateKeepResolution(resolution, entries?.[index], op, resolutionPath, `${path}.expect.entries[${index}]`, fail);
      finalIds.push(resolution.newId ?? op.referenceId);
      return;
    }
    validateDropResolution(resolution, op.resolutions, resolutionPath, fail);
  });
  if (op.resolutions.length > 0 && finalIds.length === 0) fail(`${path}.resolutions`, "must keep at least one copy");
  if (new Set(finalIds).size !== finalIds.length) {
    fail(`${path}.resolutions`, "must give every kept copy its own id; at most one may keep the duplicated id");
  }
}

function validateAddReferenceOperation(op, path, fail) {
  if (op.referenceId !== undefined && (!nonEmptyString(op.referenceId) || !REFERENCE_ID_PATTERN.test(op.referenceId))) {
    fail(`${path}.referenceId`, "must fit the reference id pattern when present");
  }
  if (op.expect !== undefined && !(isRecord(op.expect) && Object.keys(op.expect).length === 1 && op.expect.absent === true)) {
    fail(`${path}.expect`, "must be omitted or exactly {\"absent\": true}");
  }
  validateReferencePatch(op.patch, `${path}.patch`, fail);
}

function validateReferenceExpect(op, path, fail) {
  if (!isRecord(op.expect) || Object.keys(op.expect).length === 0) {
    fail(`${path}.expect`, "must name at least one live reference value");
    return;
  }
  for (const field of Object.keys(op.expect)) {
    if (!REPAIR_EXPECT_FIELDS.includes(field)) fail(`${path}.expect.${field}`, "is not a checkable reference field");
  }
}

function validateReferencePatch(patch, path, fail) {
  if (!isRecord(patch)) {
    fail(path, "must be a complete reference object");
    return;
  }
  for (const [field, value] of Object.entries(patch)) {
    if (!REFERENCE_PATCH_FIELDS.includes(field)) {
      fail(`${path}.${field}`, `is not a reference field; use ${REFERENCE_PATCH_FIELDS.join(", ")}`);
      continue;
    }
    const problem = validateReferenceValue(field, value);
    if (problem) fail(`${path}.${field}`, problem);
  }
  if (!nonEmptyString(patch.title) || patch.title !== patch.title.trim()) {
    fail(`${path}.title`, "must be a non-empty string without surrounding whitespace");
  }
  if (!["url", "doi", "pmid", "isbn"].some((field) => nonEmptyString(patch[field]))) {
    fail(path, "must carry a url, doi, pmid, or isbn so the source can be checked");
  }
}

function validateReferenceValue(field, value) {
  if (field === "url" || field === "archiveUrl") {
    return value === null || (typeof value === "string" && isHttpUrl(value)) ? null : "must be an http(s) URL or null";
  }
  if (field === "doi") {
    return value === null || (typeof value === "string" && value.trim() === value && normalizeDoi(value) === value.toLowerCase())
      ? null
      : "must be a bare DOI such as 10.1000/xyz, or null";
  }
  if (field === "pmid") {
    return value === null || (typeof value === "string" && normalizePmid(value) === value)
      ? null
      : "must be a PMID of 5 to 10 digits as a string, or null";
  }
  if (field === "authors") {
    return Array.isArray(value) && value.every(nonEmptyString) ? null : "must be an array of non-empty strings";
  }
  if (field === "type") return REFERENCE_TYPES.has(value) ? null : `must be one of ${[...REFERENCE_TYPES].join(", ")}`;
  if (field === "year") {
    return value === null || typeof value === "string" || Number.isInteger(value) ? null : "must be an integer, a string, or null";
  }
  return value === null || typeof value === "string" ? null : "must be a string or null";
}

export function validateRepairManifest(manifest) {
  const errors = [];
  const fail = (path, message) => errors.push(`${path}: ${message}`);
  if (!isRecord(manifest)) return ["manifest: must be a JSON object"];
  if (!nonEmptyString(manifest.batchId)) fail("batchId", "is required");
  if (!nonEmptyString(manifest.scope)) fail("scope", "is required");
  if (!nonEmptyString(manifest.generatedAt) || Number.isNaN(Date.parse(manifest.generatedAt))) {
    fail("generatedAt", "must be an ISO 8601 timestamp");
  }
  if (!Array.isArray(manifest.operations) || manifest.operations.length === 0) {
    fail("operations", "must be a non-empty array");
    return errors;
  }
  manifest.operations.forEach((op, index) => {
    const path = `operations[${index}]`;
    if (!isRecord(op)) {
      fail(path, "must be an object");
      return;
    }
    if (!nonEmptyString(op.slug) || !SLUG_PATTERN.test(op.slug)) fail(`${path}.slug`, "must be a lowercase article slug");
    if (!Object.hasOwn(REPAIR_ACTION_FIELDS, op.action)) {
      fail(`${path}.action`, `must be one of ${Object.keys(REPAIR_ACTION_FIELDS).join(", ")}`);
      return;
    }
    if (op.proof !== undefined && !isRecord(op.proof)) fail(`${path}.proof`, "must be an object when present");
    if (op.action !== "deduplicate_reference_id" && op.resolutions !== undefined) {
      fail(`${path}.resolutions`, "is allowed only on deduplicate_reference_id");
    }
    if (op.mergeInto !== undefined && (!MERGEABLE_ACTIONS.has(op.action) || !nonEmptyString(op.mergeInto))) {
      fail(`${path}.mergeInto`, `is allowed only on ${[...MERGEABLE_ACTIONS].join(" and ")} and must name an existing reference id`);
    }
    if (op.action === "patch_prose_claim") {
      validateProseClaimOperation(op, path, fail);
      return;
    }
    if (op.action === "prune_legacy_citation") {
      validateLegacyPruneOperation(op, path, fail);
      return;
    }
    if (op.action === "add_reference") {
      validateAddReferenceOperation(op, path, fail);
      return;
    }
    if (op.action === "deduplicate_reference_id") {
      validateDeduplicateOperation(op, path, fail);
      return;
    }
    if (!nonEmptyString(op.referenceId)) fail(`${path}.referenceId`, "is required");
    validateReferenceExpect(op, path, fail);
    if (op.action === "replace_reference") {
      validateReferencePatch(op.patch, `${path}.patch`, fail);
      return;
    }
    if (op.action === "remove_reference") {
      if (op.patch !== undefined) fail(`${path}.patch`, "is not allowed for remove_reference");
      return;
    }
    if (!isRecord(op.patch) || Object.keys(op.patch).length === 0) {
      fail(`${path}.patch`, "must change at least one field");
      return;
    }
    const allowed = REPAIR_ACTION_FIELDS[op.action];
    for (const [field, value] of Object.entries(op.patch)) {
      if (!allowed.includes(field)) {
        fail(`${path}.patch.${field}`, `${op.action} may change only ${allowed.join(", ")}`);
        continue;
      }
      const problem = validatePatchValue(op.action, field, value);
      if (problem) fail(`${path}.patch.${field}`, problem);
      if (isRecord(op.expect) && !Object.hasOwn(op.expect, field)) {
        fail(`${path}.expect.${field}`, "must state the live value the patch replaces");
      }
    }
    if (op.action === "update_url" && !Object.hasOwn(op.patch, "url")) fail(`${path}.patch.url`, "is required for update_url");
    if (
      op.action === "replace_identifier"
      && Object.hasOwn(op.patch, "url")
      && Object.keys(identifierPatch(op.patch)).length === 0
    ) {
      fail(`${path}.patch.url`, "replace_identifier may change url only together with doi or pmid; use update_url for a link alone");
    } else if (op.action === "replace_identifier" && typeof op.patch.url === "string" && !isCompanionLinkFor(op.patch)) {
      fail(
        `${path}.patch.url`,
        "must be exactly https://doi.org/<the patched doi> or https://pubmed.ncbi.nlm.nih.gov/<the patched pmid>/",
      );
    }
  });
  return errors;
}

function stripStorageMetadata(article) {
  const { _id: _ignoredId, _creationTime: _ignoredTime, ...clean } = article;
  return clean;
}

export function loadArticleRecord(parsed, slug) {
  if (Array.isArray(parsed)) {
    const matches = parsed.filter((entry) => isRecord(entry) && entry.slug === slug);
    if (matches.length !== 1) {
      throw new Error(`The article export holds ${matches.length} articles with slug ${slug}; expected exactly one.`);
    }
    return { article: stripStorageMetadata(matches[0]), source: "export" };
  }
  if (isRecord(parsed) && isRecord(parsed.data) && isRecord(parsed.meta) && typeof parsed.meta.api_version === "string") {
    const article = { ...parsed.data };
    if (isRecord(article.pharmacology)) {
      const { receptor_profile: _derived, ...pharmacology } = article.pharmacology;
      article.pharmacology = pharmacology;
    }
    for (const field of PUBLIC_API_ONLY_FIELDS) delete article[field];
    return { article, source: "public-api" };
  }
  if (isRecord(parsed) && isRecord(parsed.article)) return { article: stripStorageMetadata(parsed.article), source: "export" };
  if (isRecord(parsed)) return { article: stripStorageMetadata(parsed), source: "export" };
  throw new Error("The article file is neither an article export nor a public API substance record.");
}

export function stripCitationTokens(text) {
  return text.replace(CITE_TOKEN_PATTERN, "").replaceAll(CITATION_NEEDED_TOKEN, "");
}

function citationTokens(text) {
  return Array.from(text.matchAll(CITE_TOKEN_PATTERN), (match) => ({
    id: match[1],
    start: match.index,
    end: match.index + match[0].length,
  }));
}

function transformCitable(value, path, key, hooks) {
  if (typeof value === "string") return hooks.string(value, path);
  if (Array.isArray(value)) {
    if (key === "reference_ids") return hooks.referenceIds(value, path);
    return value.map((entry, index) => transformCitable(entry, `${path}[${index}]`, null, hooks));
  }
  if (isRecord(value)) {
    const next = {};
    for (const [childKey, child] of Object.entries(value)) {
      if (!path && MARKER_SKIPPED_ROOTS.has(childKey)) {
        next[childKey] = child;
        continue;
      }
      next[childKey] = transformCitable(child, path ? `${path}.${childKey}` : childKey, childKey, hooks);
    }
    return next;
  }
  return value;
}

function tokenClusters(text, tokens) {
  const clusters = [];
  for (const entry of tokens) {
    const current = clusters.at(-1);
    if (current && text.slice(current.at(-1).end, entry.start).trim() === "") current.push(entry);
    else clusters.push([entry]);
  }
  return clusters;
}

function recordMarkers(list, fieldPath, count) {
  if (count > 0) list.push({ fieldPath, count });
}

function repointMarkers(article, fromId, toId, { collapse = false } = {}) {
  const replacement = `[cite:${toId}]`;
  const markers = [];
  const collapsed = [];
  const next = transformCitable(article, "", null, {
    string(text, fieldPath) {
      const tokens = citationTokens(text);
      const moved = tokens.filter((entry) => entry.id === fromId).length;
      if (moved === 0) return text;
      const dropped = new Set();
      if (collapse) {
        for (const cluster of tokenClusters(text, tokens)) {
          const repointed = cluster.filter((entry) => entry.id === fromId).length;
          if (repointed === 0 || !cluster.some((entry) => entry.id === toId)) continue;
          for (const entry of cluster.filter((item) => item.id === fromId || item.id === toId).slice(-repointed)) {
            dropped.add(entry);
          }
        }
      }
      let result = "";
      let cursor = 0;
      for (const entry of tokens) {
        if (entry.id !== fromId && !dropped.has(entry)) continue;
        result += text.slice(cursor, entry.start) + (dropped.has(entry) ? "" : replacement);
        cursor = entry.end;
      }
      recordMarkers(markers, fieldPath, moved - dropped.size);
      recordMarkers(collapsed, fieldPath, dropped.size);
      return result + text.slice(cursor);
    },
    referenceIds(ids, fieldPath) {
      const moved = ids.filter((id) => id === fromId).length;
      if (moved === 0) return ids;
      const mapped = ids.map((id) => (id === fromId ? toId : id));
      const positions = mapped.flatMap((id, position) => (id === toId ? [position] : []));
      const dropped = new Set(collapse && ids.includes(toId) ? positions.slice(-moved) : []);
      recordMarkers(markers, fieldPath, moved - dropped.size);
      recordMarkers(collapsed, fieldPath, dropped.size);
      return mapped.filter((_id, position) => !dropped.has(position));
    },
  });
  return { article: next, markers, collapsed };
}

function splitMarkers(article, fromId, toIds) {
  const markers = [];
  const collapsed = [];
  const adjustments = [];
  const record = (fieldPath, moved, written) => {
    recordMarkers(markers, fieldPath, moved);
    recordMarkers(collapsed, fieldPath, moved * toIds.length - written);
    if (written !== moved) adjustments.push({ fieldPath, count: written - moved });
  };
  const next = transformCitable(article, "", null, {
    string(text, fieldPath) {
      const tokens = citationTokens(text);
      const moved = tokens.filter((entry) => entry.id === fromId).length;
      if (moved === 0) return text;
      let result = "";
      let cursor = 0;
      let written = 0;
      for (const cluster of tokenClusters(text, tokens)) {
        const emitted = new Set();
        for (const entry of cluster) {
          if (entry.id !== fromId) continue;
          const fresh = toIds.filter((id) => !emitted.has(id));
          for (const id of fresh) emitted.add(id);
          result += text.slice(cursor, entry.start) + fresh.map((id) => `[cite:${id}]`).join("");
          cursor = entry.end;
          written += fresh.length;
        }
      }
      record(fieldPath, moved, written);
      return result + text.slice(cursor);
    },
    referenceIds(ids, fieldPath) {
      const moved = ids.filter((id) => id === fromId).length;
      if (moved === 0) return ids;
      const emitted = new Set();
      const mapped = ids.flatMap((id) => {
        if (id !== fromId) return [id];
        const fresh = toIds.filter((toId) => !emitted.has(toId));
        for (const toId of fresh) emitted.add(toId);
        return fresh;
      });
      record(fieldPath, moved, mapped.length - (ids.length - moved));
      return mapped;
    },
  });
  return { article: next, markers, collapsed, adjustments };
}

function citingFields(article, referenceId) {
  const fields = [];
  transformCitable(article, "", null, {
    string(text, fieldPath) {
      if (citationTokens(text).some((entry) => entry.id === referenceId)) fields.push(fieldPath);
      return text;
    },
    referenceIds(ids, fieldPath) {
      if (ids.includes(referenceId)) fields.push(fieldPath);
      return ids;
    },
  });
  return fields;
}

function removeMarkers(article, referenceId) {
  const markers = [];
  const orphaned = [];
  const next = transformCitable(article, "", null, {
    string(text, fieldPath) {
      const tokens = citationTokens(text);
      const targets = tokens.filter((entry) => entry.id === referenceId);
      if (targets.length === 0) return text;
      for (const cluster of tokenClusters(text, tokens)) {
        if (cluster.some((entry) => entry.id === referenceId) && !cluster.some((entry) => entry.id !== referenceId)) {
          orphaned.push({ fieldPath, offset: cluster[0].start });
        }
      }
      markers.push({ fieldPath, count: targets.length });
      let result = text;
      for (const entry of [...targets].reverse()) result = result.slice(0, entry.start) + result.slice(entry.end);
      return result;
    },
    referenceIds(ids, fieldPath) {
      const count = ids.filter((id) => id === referenceId).length;
      if (count === 0) return ids;
      const remaining = ids.filter((id) => id !== referenceId);
      if (remaining.length === 0) orphaned.push({ fieldPath, offset: null });
      markers.push({ fieldPath, count });
      return remaining;
    },
  });
  return { article: next, markers, orphaned };
}

function countMarkers(article, referenceId) {
  let total = 0;
  transformCitable(article, "", null, {
    string(text) {
      total += citationTokens(text).filter((entry) => entry.id === referenceId).length;
      return text;
    },
    referenceIds(ids) {
      total += ids.filter((id) => id === referenceId).length;
      return ids;
    },
  });
  return total;
}

function collectLeaves(value, path, key, leaves) {
  if (Array.isArray(value) && key === "reference_ids") {
    leaves.set(path, { kind: "reference_ids", value });
    return leaves;
  }
  if (Array.isArray(value)) {
    leaves.set(path, { kind: "array", value: value.length });
    value.forEach((entry, index) => collectLeaves(entry, `${path}[${index}]`, null, leaves));
    return leaves;
  }
  if (isRecord(value)) {
    leaves.set(path, { kind: "object", value: Object.keys(value).sort() });
    for (const [childKey, child] of Object.entries(value)) {
      if (!path && childKey === "references") continue;
      collectLeaves(child, path ? `${path}.${childKey}` : childKey, childKey, leaves);
    }
    return leaves;
  }
  leaves.set(path, { kind: typeof value === "string" ? "string" : "scalar", value });
  return leaves;
}

function withoutEntries(list, removedEntries) {
  const remaining = Array.isArray(list) ? list.slice() : [];
  for (const removed of removedEntries) {
    const position = remaining.findIndex((entry) => sameValue(entry, removed));
    if (position !== -1) remaining.splice(position, 1);
  }
  return remaining;
}

function assertLegacyPrunes(before, after, legacyRemovals) {
  for (const [field, removedEntries] of Object.entries(legacyRemovals)) {
    const beforeList = Array.isArray(before?.[field]) ? before[field] : [];
    const expected = withoutEntries(beforeList, removedEntries);
    if (beforeList.length - expected.length !== removedEntries.length || !sameValue(after?.[field], expected)) {
      throw new RepairRefusal(
        "prose_changed",
        `${field} would change beyond the ${removedEntries.length} pruned legacy entr${removedEntries.length === 1 ? "y" : "ies"}.`,
        { fieldPath: field },
      );
    }
  }
}

export function assertProseInvariant(
  before,
  after,
  { removedIds = [], collapsed = [], expanded = [], proseFields = [], legacyRemovals = {} } = {},
) {
  const removed = new Set(removedIds);
  const editedProse = new Set(proseFields);
  const prunedRoots = new Set(Object.keys(legacyRemovals));
  assertLegacyPrunes(before, after, legacyRemovals);
  const collapsedByField = new Map();
  for (const { fieldPath, count } of collapsed) {
    collapsedByField.set(fieldPath, (collapsedByField.get(fieldPath) ?? 0) + count);
  }
  for (const { fieldPath, count } of expanded) {
    collapsedByField.set(fieldPath, (collapsedByField.get(fieldPath) ?? 0) - count);
  }
  const beforeLeaves = collectLeaves(before, "", null, new Map());
  const afterLeaves = collectLeaves(after, "", null, new Map());
  const paths = new Set([...beforeLeaves.keys(), ...afterLeaves.keys()]);
  let stringFields = 0;
  for (const path of paths) {
    const root = path.split(/[.[]/, 1)[0];
    if (prunedRoots.has(root)) continue;
    const left = beforeLeaves.get(path);
    const right = afterLeaves.get(path);
    const label = path || "article";
    if (!left || !right || left.kind !== right.kind) {
      throw new RepairRefusal("prose_changed", `${label} changed shape.`, { fieldPath: label });
    }
    if (left.kind === "string" && editedProse.has(path)) {
      stringFields += 1;
      continue;
    }
    if (MARKER_SKIPPED_ROOTS.has(root)) {
      if (!sameValue(left.value, right.value)) {
        throw new RepairRefusal("prose_changed", `${label} is outside the citable surface and must not change.`, { fieldPath: label });
      }
      continue;
    }
    if (left.kind === "string") {
      stringFields += 1;
      if (stripCitationTokens(left.value) !== stripCitationTokens(right.value)) {
        throw new RepairRefusal("prose_changed", `${label} text differs once citation markers are stripped.`, { fieldPath: label });
      }
      const expected = citationTokens(left.value).filter((entry) => !removed.has(entry.id)).length
        - (collapsedByField.get(path) ?? 0);
      const afterTokens = citationTokens(right.value);
      const actual = afterTokens.length;
      if (
        expected !== actual
        || afterTokens.some((entry) => removed.has(entry.id))
        || right.value.split(CITATION_NEEDED_TOKEN).length !== left.value.split(CITATION_NEEDED_TOKEN).length
      ) {
        throw new RepairRefusal(
          "marker_count_changed",
          `${label} would hold ${actual} citation marker(s) instead of ${expected}.`,
          { fieldPath: label },
        );
      }
      continue;
    }
    if (left.kind === "reference_ids") {
      if (left.value.filter((id) => !removed.has(id)).length - (collapsedByField.get(path) ?? 0) !== right.value.length) {
        throw new RepairRefusal("marker_count_changed", `${label} would change its reference id count.`, { fieldPath: label });
      }
      continue;
    }
    if (!sameValue(left.value, right.value)) {
      throw new RepairRefusal("prose_changed", `${label} changed.`, { fieldPath: label });
    }
  }
  return { stringFields };
}

function countIds(references) {
  const counts = new Map();
  for (const reference of references) counts.set(reference.id, (counts.get(reference.id) ?? 0) + 1);
  return counts;
}

export function splitTargetKey(referenceId, copy) {
  return `split:${referenceId}#${copy}`;
}

function targetKeys(references) {
  const counts = countIds(references);
  const seen = new Map();
  return references.map((reference) => {
    if (counts.get(reference.id) < 2) return reference.id;
    const copy = seen.get(reference.id) ?? 0;
    seen.set(reference.id, copy + 1);
    return splitTargetKey(reference.id, copy);
  });
}

function assertSplitIdsSettled(afterReferences, targets) {
  const afterCounts = countIds(afterReferences);
  const retained = new Map();
  for (const target of targets.values()) {
    if (!target.splitFrom) continue;
    retained.set(target.splitFrom, (retained.get(target.splitFrom) ?? false) || target.finalId === target.splitFrom);
  }
  for (const [referenceId, keepsId] of retained) {
    const count = afterCounts.get(referenceId) ?? 0;
    if (count !== (keepsId ? 1 : 0)) {
      throw new RepairRefusal(
        keepsId ? "duplicate_reference_id" : "reference_not_removed",
        `The repaired article would hold ${count} references under the deduplicated id ${referenceId}; expected ${keepsId ? 1 : 0}.`,
      );
    }
  }
}

export function assertOnlyTargetedReferencesChanged(beforeReferences, afterReferences, targets) {
  const afterById = new Map(afterReferences.map((reference) => [reference.id, reference]));
  const beforeIds = new Set(beforeReferences.map((reference) => reference.id));
  const repairedIds = new Set(
    [...targets.values()].filter((target) => target.finalId !== null && !target.merged).map((target) => target.finalId),
  );
  const beforeKeys = targetKeys(beforeReferences);
  const untargetedBefore = beforeReferences.filter((_reference, position) => !targets.has(beforeKeys[position]));
  const untargetedAfter = afterReferences.filter((reference) => !repairedIds.has(reference.id));
  for (const [position, reference] of untargetedBefore.entries()) {
    const counterpart = untargetedAfter[position];
    if (counterpart && !beforeIds.has(counterpart.id)) {
      throw new RepairRefusal("unexpected_reference", `${counterpart.id} would appear without a manifest operation.`);
    }
    if (!sameValue(counterpart, reference)) {
      throw new RepairRefusal("untargeted_reference_changed", `${reference.id} is not in the manifest but would change.`);
    }
  }
  if (untargetedAfter.length > untargetedBefore.length) {
    throw new RepairRefusal(
      "unexpected_reference",
      `${untargetedAfter[untargetedBefore.length].id} would appear without a manifest operation.`,
    );
  }
  const afterCounts = countIds(afterReferences);
  for (const id of repairedIds) {
    if (afterCounts.get(id) !== 1) {
      throw new RepairRefusal("duplicate_reference_id", `The repaired article would hold ${afterCounts.get(id) ?? 0} references under ${id}.`);
    }
  }
  assertSplitIdsSettled(afterReferences, targets);
  for (const [position, reference] of beforeReferences.entries()) {
    const target = targets.get(beforeKeys[position]);
    if (!target) continue;
    if (target.finalId === null) {
      if (!target.splitFrom && afterById.has(reference.id)) {
        throw new RepairRefusal("reference_not_removed", `${reference.id} should be removed but remains.`);
      }
      continue;
    }
    const repaired = afterById.get(target.finalId);
    if (!repaired) throw new RepairRefusal("reference_missing", `${target.finalId} is missing after the repair.`);
    if (!target.splitFrom && target.finalId !== reference.id && afterById.has(reference.id)) {
      throw new RepairRefusal("reference_not_removed", `${reference.id} remains after its id cutover.`);
    }
    if (target.merged) continue;
    for (const field of new Set([...Object.keys(reference), ...Object.keys(repaired)])) {
      if (field === "id" || sameValue(reference[field], repaired[field])) continue;
      if (!target.fields.has(field)) {
        throw new RepairRefusal("untargeted_field_changed", `${reference.id}.${field} would change outside the manifest.`);
      }
    }
  }
  return { untouched: untargetedBefore.length };
}

export function requiresIdCutover(live, patched) {
  return !haveCompatibleReferenceIdentity(live, patched);
}

function sharedIdentifiers(left, right) {
  const shared = [];
  const leftDoi = normalizeDoi(left?.doi) || normalizeDoi(left?.url);
  const leftPmid = normalizePmid(left?.pmid) || normalizePmid(left?.url);
  if (leftDoi && leftDoi === (normalizeDoi(right?.doi) || normalizeDoi(right?.url))) shared.push(`doi ${leftDoi}`);
  if (leftPmid && leftPmid === (normalizePmid(right?.pmid) || normalizePmid(right?.url))) shared.push(`pmid ${leftPmid}`);
  return shared;
}

export function fitReferenceId(id) {
  const limit = REFERENCE_ID_MAX_LENGTH - REFERENCE_ID_SUFFIX_ROOM;
  if (id.length <= limit) return id;
  const hash = createHash("sha256").update(id).digest("hex").slice(0, REFERENCE_ID_HASH_LENGTH);
  return `${id.slice(0, limit - hash.length - 1).replace(/[-._:]+$/, "")}-${hash}`;
}

function nextReferenceId(patched, references) {
  const taken = new Set(references.map((reference) => reference.id));
  const baseId = fitReferenceId(deterministicReferenceId(patched));
  let candidate = baseId;
  let suffix = 2;
  while (taken.has(candidate)) candidate = `${baseId}-${suffix++}`;
  return candidate;
}

function assertNoDanglingMarkers(article, originalReferences, editedFields = new Set()) {
  const finalIds = new Set((Array.isArray(article.references) ? article.references : []).map((reference) => reference.id));
  const knownIds = new Set([...originalReferences.map((reference) => reference.id), ...finalIds]);
  const dangling = [];
  const inspect = (ids, fieldPath) => {
    const strict = editedFields.has(fieldPath);
    for (const id of ids) {
      if ((strict || knownIds.has(id)) && !finalIds.has(id)) dangling.push(`${fieldPath} [cite:${id}]`);
    }
  };
  transformCitable(article, "", null, {
    string(text, fieldPath) {
      inspect(citationTokens(text).map((entry) => entry.id), fieldPath);
      return text;
    },
    referenceIds(ids, fieldPath) {
      inspect(ids, fieldPath);
      return ids;
    },
  });
  if (dangling.length > 0) {
    throw new RepairRefusal("dangling_marker", `Markers would name a missing reference: ${dangling.join(", ")}.`);
  }
}

function expectMismatches(reference, expect) {
  return Object.entries(expect)
    .filter(([field, value]) => !sameFieldValue(field, reference[field], value))
    .map(([field, value]) => ({ field, expected: value, live: reference[field] ?? null }));
}

function patchApplied(reference, patch) {
  return Object.entries(patch).every(([field, value]) => sameFieldValue(field, reference[field], value));
}

function carriesAnyIdentifier(reference) {
  return referenceCarriesIdentifier(reference)
    || Boolean(normalizeDoi(reference?.url) || normalizePmid(reference?.url));
}

function identityRefusal(slug, reference, identity, detail = "") {
  const findings = identity.findings.length > 0
    ? ` (${identity.findings.map((finding) => `${finding.code}: ${finding.message}`).join("; ")})`
    : "";
  return new RepairRefusal(
    "identity_not_verified",
    `${slug}/${reference.id} resolved as ${identity.status}${findings}${detail}.`,
    { identity },
  );
}

function assertIdentityAccepted(slug, reference, identity) {
  if (identity.status === "verified") return;
  if (identity.status === "no_identifier" && !carriesAnyIdentifier(reference)) return;
  const detail = identity.status === "no_identifier"
    ? `, but ${reference?.doi || reference?.pmid ? "its doi or pmid field" : "its URL"} carries an identifier `
      + "the identity check did not resolve; set the doi or pmid field so it can be checked"
    : "";
  throw identityRefusal(slug, reference, identity, detail);
}

function urlIdentifierConflicts(reference) {
  const url = typeof reference?.url === "string" ? reference.url.trim() : "";
  const conflicts = [];
  const fieldDoi = normalizeDoi(reference?.doi);
  const urlDoi = DOI_URL_PATTERN.test(url) ? normalizeDoi(url) : "";
  if (fieldDoi && urlDoi && fieldDoi !== urlDoi) conflicts.push(`DOI ${urlDoi} while its doi field holds ${fieldDoi}`);
  const fieldPmid = normalizePmid(reference?.pmid);
  const urlPmid = normalizePmid(url);
  if (fieldPmid && urlPmid && fieldPmid !== urlPmid) conflicts.push(`PMID ${urlPmid} while its pmid field holds ${fieldPmid}`);
  return conflicts;
}

function assertUrlNamesSameRecord(slug, reference) {
  const conflicts = urlIdentifierConflicts(reference);
  if (conflicts.length === 0) return;
  throw new RepairRefusal(
    "identity_url_conflict",
    `${slug}/${reference.id} would link to ${conflicts.join(" and ")}. The identity check resolves the fields, not `
      + "a URL beside them, so the link would name a different record. Patch the URL and the identifier together.",
    { referenceId: reference.id, conflicts },
  );
}

function findCompletedCutover(references, op) {
  const context = Object.fromEntries(Object.entries(op.expect).filter(([field]) => !Object.hasOwn(op.patch, field)));
  const matches = references.filter((reference) => (
    reference.id !== op.referenceId
    && patchApplied(reference, op.patch)
    && patchApplied(reference, context)
  ));
  return matches.length === 1 ? matches[0] : null;
}

function assertLegalityCitationsMovable(slug, article, currentId, finalReference) {
  if (finalReference.sourceType === LEGAL_SOURCE_TYPE) return;
  const fields = citingFields(article, currentId).filter((fieldPath) => LEGALITY_CITATION_FIELD.test(fieldPath));
  if (fields.length === 0) return;
  throw new RepairRefusal(
    "legality_cites_non_government_source",
    `${slug}/${currentId} is cited in ${fields.join(", ")}. The repair moves those markers to ${finalReference.id}, `
      + `whose sourceType is ${finalReference.sourceType ?? "unset"}, and a rewritten legality field may cite only `
      + `${LEGAL_SOURCE_TYPE} sources. When its link is on an official legal host, add "sourceType": "${LEGAL_SOURCE_TYPE}" `
      + "to the patch and the live sourceType to expect; otherwise replace that legality citation in the legality workflow first.",
    { referenceId: currentId, fields },
  );
}

function assertOfficialLegalLink(slug, reference, currentId, reason) {
  const link = officialLegalLinkHost(reference);
  if (link.official) return;
  throw new RepairRefusal(
    "not_official_legal_host",
    `${slug}/${currentId} ${reason}, but its link is on ${link.host ?? "no http(s) host"}, which is not an official `
      + `government or regulatory host. A legality citation must point at the law or the regulator itself; `
      + "a literature database, chemical database, or commercial copy does not qualify.",
    { referenceId: currentId, host: link.host },
  );
}

function legalityFieldChanges(before, after) {
  const changes = [];
  const beforeCountries = isRecord(before?.legality?.countries) ? before.legality.countries : {};
  const afterCountries = isRecord(after?.legality?.countries) ? after.legality.countries : {};
  for (const [country, entry] of Object.entries(afterCountries)) {
    if (!isRecord(entry)) continue;
    for (const field of LEGALITY_TEXT_FIELDS) {
      const text = typeof entry[field] === "string" ? entry[field] : "";
      if (text === (beforeCountries[country]?.[field] ?? "")) continue;
      changes.push({ fieldPath: `legality.countries.${country}.${field}`, ids: citationTokens(text).map((token) => token.id) });
    }
  }
  return changes;
}

function assertRewrittenLegalityCitesGovernment(slug, before, after) {
  const byId = new Map((Array.isArray(after.references) ? after.references : []).map((reference) => [reference.id, reference]));
  const blocking = new Map();
  for (const { fieldPath, ids } of legalityFieldChanges(before, after)) {
    for (const id of ids) {
      const reference = byId.get(id);
      if (!reference || reference.sourceType === LEGAL_SOURCE_TYPE) continue;
      const entry = blocking.get(id) ?? { id, fields: [], ...officialLegalLinkHost(reference), sourceType: reference.sourceType ?? null };
      entry.fields.push(fieldPath);
      blocking.set(id, entry);
    }
  }
  if (blocking.size === 0) return;
  const lines = [...blocking.values()].map((entry) => (
    `${entry.id} (sourceType ${entry.sourceType ?? "unset"}, host ${entry.host ?? "none"}, cited in ${entry.fields.join(", ")}): `
      + (entry.official
        ? `add an update_metadata operation with patch {"sourceType": "${LEGAL_SOURCE_TYPE}"}`
        : "its link is not an official legal host, so replace that citation in the legality workflow")
  ));
  throw new RepairRefusal(
    "legality_cocited_non_government_source",
    `${slug}: the repair rewrites legality fields whose other citations are not ${LEGAL_SOURCE_TYPE} sources, `
      + `and a rewritten legality field may cite only those. ${lines.join("; ")}.`,
    { references: [...blocking.values()] },
  );
}

function identitySummary(result) {
  return {
    status: result?.status ?? "missing",
    findings: Array.isArray(result?.findings)
      ? result.findings.map((finding) => ({ code: finding.code, field: finding.field, message: finding.message }))
      : [],
    resolved: result?.resolved ?? null,
  };
}

function withoutId(reference) {
  const { id: _ignoredId, ...rest } = reference ?? {};
  return rest;
}

function identitiesMatch(left, right) {
  if (sharedIdentifiers(left, right).length > 0) return true;
  const leftIdentity = withoutId(left);
  const rightIdentity = withoutId(right);
  return haveCompatibleReferenceIdentity(leftIdentity, rightIdentity) && referenceIdentitiesOverlap(leftIdentity, rightIdentity);
}

function citedInLegality(article, referenceId) {
  return citingFields(article, referenceId).some((fieldPath) => LEGALITY_CITATION_FIELD.test(fieldPath));
}

async function verifyWhenIdentified(slug, reference, verifyIdentity, fetchImpl) {
  if (!carriesAnyIdentifier(reference)) return null;
  const summary = identitySummary(await verifyIdentity(reference, fetchImpl ? { fetchImpl } : {}));
  assertIdentityAccepted(slug, reference, summary);
  return summary;
}

function assertValidReference(reference) {
  const normalized = normalizeIncomingReference(reference);
  if (normalized.ok === false) throw new RepairRefusal("invalid_reference", `${reference.id}: ${normalized.reason}`);
}

function planProseClaim(slug, article, op) {
  const segments = parseFieldPath(op.fieldPath);
  const fieldPath = formatFieldPath(segments);
  const current = readFieldPath(article, segments);
  if (typeof current !== "string") {
    throw new RepairRefusal("field_not_string", `${slug} has no string field at ${fieldPath}.`, { fieldPath });
  }
  const expected = op.expect.text;
  const replacement = op.patch.text;
  const expectHits = occurrences(current, expected);
  const patchHits = occurrences(current, replacement);
  const insidePatch = (start) => patchHits.length === 1
    && start >= patchHits[0]
    && start + expected.length <= patchHits[0] + replacement.length;
  if (patchHits.length === 1 && expectHits.every(insidePatch)) return { fieldPath, article: null };
  if (expectHits.length === 0) {
    throw new RepairRefusal("claim_not_found", `${slug}.${fieldPath} does not contain the expected text.`, { fieldPath });
  }
  if (expectHits.length > 1) {
    throw new RepairRefusal(
      "ambiguous_claim",
      `${slug}.${fieldPath} contains the expected text ${expectHits.length} times; widen expect.text until it matches once.`,
      { fieldPath, matches: expectHits.length },
    );
  }
  const [start] = expectHits;
  const next = current.slice(0, start) + replacement + current.slice(start + expected.length);
  const check = proseClaimCheck(next, expected, replacement);
  if (!check.ok) {
    throw new RepairRefusal(
      "ambiguous_patch_result",
      `${slug}.${fieldPath} would not read back as one patch: ${check.detail}. Widen expect.text and patch.text `
        + "until patch.text occurs once in the result and expect.text only inside it.",
      { fieldPath, detail: check.detail },
    );
  }
  return { fieldPath, article: writeFieldPath(article, segments, next) };
}

function planLegacyPrune(slug, article, op) {
  const list = Array.isArray(article[op.legacyField]) ? article[op.legacyField] : [];
  const matches = list.filter((entry) => (
    isRecord(entry)
    && entry.url === op.expect.url
    && (op.expect.name === undefined || entry.name === op.expect.name)
  ));
  if (matches.length === 0) return null;
  if (matches.some((entry) => !sameValue(entry, matches[0]))) {
    throw new RepairRefusal(
      "ambiguous_legacy_citation",
      `${slug}.${op.legacyField} holds ${matches.length} different entries with url ${op.expect.url}; add expect.name to pick one.`,
      { legacyField: op.legacyField, matches },
    );
  }
  return {
    article: { ...article, [op.legacyField]: list.filter((entry) => !matches.includes(entry)) },
    removed: matches,
  };
}

function keptCopies(op) {
  return op.resolutions.flatMap((resolution, copy) => (
    resolution.action === "keep"
      ? [{ copy, finalId: resolution.newId ?? op.referenceId, patch: resolution.patch ?? {} }]
      : []
  ));
}

function sharesIdentityKey(left, right) {
  const leftKeys = new Set(getReferenceIdentityKeys(left));
  return getReferenceIdentityKeys(right).some((key) => leftKeys.has(key)) && haveCompatibleReferenceIdentity(left, right);
}

function sameApartFromId(left, right) {
  const strip = ({ id: _id, supportStatus: _status, metadataProvenance: _provenance, ...rest }) => rest;
  return sameValue(strip(left), strip(right));
}

function completedSplit(slug, article, op, laterOps = []) {
  const references = Array.isArray(article.references) ? article.references : [];
  const counts = countIds(references);
  const kept = keptCopies(op);
  const problems = [];
  for (const { copy, finalId, patch } of kept) {
    const baseExpected = { ...op.expect.entries[copy], ...patch };
    const finalExpected = { ...baseExpected };
    let removedLater = false;
    let cutoverLater = false;
    for (const later of laterOps) {
      if (later.referenceId !== finalId) continue;
      if (later.action === "remove_reference" || later.mergeInto) {
        removedLater = true;
      } else if (isRecord(later.patch)) {
        Object.assign(finalExpected, later.patch);
        if (later.action === "replace_reference" || later.action === "update_url" || later.action === "replace_identifier") {
          cutoverLater = true;
        }
      }
    }
    const reference = references.find((candidate) => candidate.id === finalId);
    if (removedLater && !reference && countMarkers(article, finalId) === 0) {
      continue;
    }
    if (!reference && cutoverLater) {
      const moved = references.filter((candidate) => expectMismatches(candidate, finalExpected).length === 0);
      if (moved.length === 1 && counts.get(moved[0].id) === 1) continue;
    }
    if (!reference || counts.get(finalId) !== 1) {
      problems.push(`${finalId} is ${reference ? "duplicated" : "missing"}`);
      continue;
    }
    const baseMismatches = expectMismatches(reference, baseExpected);
    const finalMismatches = expectMismatches(reference, finalExpected);
    if (baseMismatches.length > 0 && finalMismatches.length > 0) {
      problems.push(`${finalId} ${finalMismatches.map((mismatch) => `${mismatch.field} is ${render(mismatch.live)}`).join(", ")}`);
    }
  }
  const keepsId = kept.some((entry) => entry.finalId === op.referenceId);
  if (!keepsId && (counts.has(op.referenceId) || countMarkers(article, op.referenceId) > 0)) {
    problems.push(`${op.referenceId} is still ${counts.has(op.referenceId) ? "held" : "cited"}`);
  }
  if (problems.length === 0) return kept.map((entry) => entry.finalId);
  throw new RepairRefusal(
    "duplicate_not_found",
    `${slug} holds ${counts.get(op.referenceId) ?? 0} reference(s) under ${op.referenceId}, but the manifest expects `
      + `${op.expect.entries.length} copies, and the split it describes is not in place: ${problems.join("; ")}.`,
    { referenceId: op.referenceId, problems },
  );
}

function assertDropJustified(slug, op, copies, keptByCopy, copy) {
  const resolution = op.resolutions[copy];
  const dropped = copies[copy];
  const target = copies[resolution.duplicateOf];
  const kept = keptByCopy.get(resolution.duplicateOf);
  if (sharesIdentityKey(dropped, target)) return;
  if (nonEmptyString(resolution.justification) && (sharesIdentityKey(dropped, kept) || sameApartFromId(dropped, target))) return;
  throw new RepairRefusal(
    "drop_not_duplicate",
    `${slug}/${op.referenceId} copy ${copy} (${render(dropped.url ?? dropped.title)}) shares no normalized url, doi, pmid, or `
      + `isbn with kept copy ${resolution.duplicateOf}, and is not an exact copy of it with a justification. Keep it `
      + "under its own newId instead.",
    { referenceId: op.referenceId, copy, duplicateOf: resolution.duplicateOf },
  );
}

function assertSplitIdFree(slug, op, originalReferences, references, article, finalId) {
  if (finalId === op.referenceId) return;
  const holder = references.some((reference) => reference.id === finalId)
    || originalReferences.some((reference) => reference.id === finalId);
  const cited = countMarkers(article, finalId) > 0;
  if (!holder && !cited) return;
  throw new RepairRefusal(
    "reference_id_taken",
    `${slug} already ${holder ? "holds a reference under" : "cites"} ${finalId}, so a kept copy of ${op.referenceId} `
      + "cannot take it. Name a free newId.",
    { referenceId: finalId },
  );
}

function assertSplitLegality(slug, article, op, keptReferences) {
  if (!citedInLegality(article, op.referenceId)) return;
  for (const kept of keptReferences) {
    assertLegalityCitationsMovable(slug, article, op.referenceId, kept);
    assertOfficialLegalLink(slug, kept, op.referenceId, `is cited in a legality field and would move to ${kept.id}`);
  }
}

async function planSplit({ slug, working, op, originalReferences, verifyIdentity, fetchImpl, laterOps = [] }) {
  const references = Array.isArray(working.references) ? working.references : [];
  const positions = references.flatMap((reference, position) => (reference.id === op.referenceId ? [position] : []));
  if (positions.length < 2) return { finalIds: completedSplit(slug, working, op, laterOps) };
  const copies = positions.map((position) => references[position]);
  if (copies.length !== op.expect.entries.length) {
    throw new RepairRefusal(
      "expect_mismatch",
      `${slug} holds ${copies.length} references under ${op.referenceId}; the manifest expects ${op.expect.entries.length}.`,
      { referenceId: op.referenceId, live: copies.length },
    );
  }
  copies.forEach((copy, index) => {
    const mismatches = expectMismatches(copy, op.expect.entries[index]);
    if (mismatches.length === 0) return;
    throw new RepairRefusal(
      "expect_mismatch",
      `${slug}/${op.referenceId} copy ${index} differs from the manifest: ${mismatches
        .map((mismatch) => `${mismatch.field} is ${render(mismatch.live)}, manifest expects ${render(mismatch.expected)}`)
        .join("; ")}.`,
      { referenceId: op.referenceId, copy: index, mismatches },
    );
  });

  const kept = keptCopies(op);
  const keptByCopy = new Map();
  for (const { copy, finalId, patch } of kept) {
    assertSplitIdFree(slug, op, originalReferences, references, working, finalId);
    const live = copies[copy];
    const reference = { ...live, ...patch, id: finalId };
    assertValidReference(reference);
    if (Object.hasOwn(patch, "sourceType") && !sameValue(live.sourceType, patch.sourceType)) {
      assertOfficialLegalLink(slug, reference, op.referenceId, `copy ${copy} would be marked ${LEGAL_SOURCE_TYPE}`);
    }
    keptByCopy.set(copy, reference);
  }
  const keptReferences = [...keptByCopy.values()];
  for (const [index, reference] of keptReferences.entries()) {
    const others = [
      ...references.filter((candidate) => candidate.id !== op.referenceId),
      ...keptReferences.filter((_candidate, other) => other !== index),
    ];
    const collision = others.find((candidate) => identitiesMatch(candidate, reference));
    if (!collision) continue;
    throw new RepairRefusal(
      "duplicate_identifier",
      `${slug}/${reference.id} would name the same source as ${collision.id}. Resolve one copy as drop_duplicate of `
        + "the other, or repair the other reference first.",
      { referenceId: reference.id, duplicateIds: [collision.id] },
    );
  }
  op.resolutions.forEach((resolution, copy) => {
    if (resolution.action === "drop_duplicate") assertDropJustified(slug, op, copies, keptByCopy, copy);
  });
  assertSplitLegality(slug, working, op, keptReferences);
  const identities = [];
  for (const reference of keptReferences) {
    identities.push({ referenceId: reference.id, identity: await verifyWhenIdentified(slug, reference, verifyIdentity, fetchImpl) });
  }

  const dropped = new Set(positions.filter((_position, copy) => op.resolutions[copy].action !== "keep"));
  const nextReferences = references.flatMap((reference, position) => {
    if (dropped.has(position)) return [];
    const copy = positions.indexOf(position);
    return [copy === -1 ? reference : keptByCopy.get(copy)];
  });
  const finalIds = kept.map((entry) => entry.finalId);
  const split = splitMarkers({ ...working, references: nextReferences }, op.referenceId, finalIds);
  const changes = copies.map((copy, index) => ({
    field: `copy[${index}]`,
    before: { id: copy.id, url: copy.url ?? null, title: copy.title ?? null },
    after: keptByCopy.has(index)
      ? { id: keptByCopy.get(index).id, ...(op.resolutions[index].patch ?? {}) }
      : null,
  }));
  return { article: split.article, finalIds, split, changes, identities, kept };
}

export async function buildRepairPlan({ article, manifest, slug, verifyIdentity, fetchImpl }) {
  if (!isRecord(article)) throw new Error(`No article to repair for ${slug}.`);
  if (typeof verifyIdentity !== "function") throw new Error("buildRepairPlan requires a verifyIdentity function.");
  const errors = validateRepairManifest(manifest);
  if (errors.length > 0) throw new RepairRefusal("invalid_manifest", errors.join("; "));
  const operations = manifest.operations.filter((op) => op.slug === slug);
  if (operations.length === 0) throw new RepairRefusal("no_operations", `The manifest has no operation for ${slug}.`);

  const before = structuredClone(article);
  let working = structuredClone(article);
  const originalReferences = Array.isArray(before.references) ? before.references : [];
  const targets = new Map();
  const idRemap = new Map();
  const originOf = new Map(originalReferences.map((reference) => [reference.id, reference.id]));
  const mergedIds = new Set();
  const removedIds = [];
  const collapsed = [];
  const planned = [];
  const proseFields = new Set();
  const legacyRemovals = {};
  const expanded = [];
  const retiredIds = new Set();
  const duplicateIds = new Map([...countIds(originalReferences)].filter(([, count]) => count > 1));

  const moveReference = (op, currentId, originalId, toId, { merged = false } = {}) => {
    if (merged) {
      for (const [original, mapped] of idRemap) if (mapped === currentId) mergedIds.add(original);
      mergedIds.add(op.referenceId).add(currentId).add(originalId);
    }
    idRemap.set(op.referenceId, toId);
    for (const [original, mapped] of idRemap) {
      if (mapped === currentId) idRemap.set(original, toId);
    }
    originOf.delete(currentId);
    if (!merged) originOf.set(toId, originalId);
  };

  for (const [position, op] of operations.entries()) {
    const references = Array.isArray(working.references) ? working.references : [];
    const referenceFree = REFERENCE_FREE_ACTIONS.has(op.action);
    const currentId = referenceFree || op.referenceId === undefined ? null : idRemap.get(op.referenceId) ?? op.referenceId;
    const originalId = currentId === null ? null : originOf.get(currentId) ?? currentId;
    const index = currentId === null ? -1 : references.findIndex((reference) => reference.id === currentId);
    const entry = {
      position: position + 1,
      action: op.action,
      referenceId: op.referenceId ?? null,
      resolvedReferenceId: currentId,
      status: "apply",
      changes: [],
      cutover: null,
      markers: [],
      collapsed: [],
      identity: null,
      mergedIdentity: null,
      mergedTitle: null,
      proof: op.proof ?? null,
      ...(op.action === "patch_prose_claim" ? { fieldPath: op.fieldPath } : {}),
      ...(op.action === "prune_legacy_citation" ? { legacyField: op.legacyField, legacyUrl: op.expect.url } : {}),
      ...(op.action === "replace_reference" ? { droppedFields: [] } : {}),
    };

    if (op.action === "patch_prose_claim") {
      const result = planProseClaim(slug, working, op);
      entry.fieldPath = result.fieldPath;
      if (!result.article) {
        entry.status = "already_applied";
      } else {
        working = result.article;
        proseFields.add(result.fieldPath);
        entry.changes.push({ field: result.fieldPath, before: op.expect.text, after: op.patch.text });
      }
      planned.push(entry);
      continue;
    }

    if (op.action === "prune_legacy_citation") {
      const result = planLegacyPrune(slug, working, op);
      if (!result) {
        entry.status = "already_applied";
      } else {
        working = result.article;
        legacyRemovals[op.legacyField] = [...(legacyRemovals[op.legacyField] ?? []), ...result.removed];
        for (const removed of result.removed) entry.changes.push({ field: op.legacyField, before: removed, after: null });
      }
      planned.push(entry);
      continue;
    }

    for (const id of new Set([op.referenceId, currentId, op.mergeInto].filter(Boolean))) {
      if (retiredIds.has(id)) {
        throw new RepairRefusal(
          "deduplicated_reference_named",
          `${slug}/${id} was split into new ids earlier in this manifest; name the kept copy's new id instead.`,
          { referenceId: id },
        );
      }
      if (op.action === "deduplicate_reference_id" || !duplicateIds.has(id)) continue;
      throw new RepairRefusal(
        "duplicate_reference_id",
        `${slug} holds ${duplicateIds.get(id)} references under ${id}, so the repair cannot tell which one the operation `
          + "means or which markers belong to it. Split it with deduplicate_reference_id earlier in the manifest.",
        { referenceId: id, duplicateIds: [...duplicateIds.keys()] },
      );
    }

    if (op.action === "deduplicate_reference_id") {
      const result = await planSplit({
        slug,
        working,
        op,
        originalReferences,
        verifyIdentity,
        fetchImpl,
        laterOps: operations.slice(position + 1),
      });
      duplicateIds.delete(op.referenceId);
      if (!result.finalIds.includes(op.referenceId)) retiredIds.add(op.referenceId);
      entry.resolvedReferenceId = result.finalIds[0];
      entry.split = {
        from: op.referenceId,
        to: result.finalIds,
        dropped: op.resolutions.filter((resolution) => resolution.action === "drop_duplicate").length,
      };
      if (!result.article) {
        entry.status = "already_applied";
        planned.push(entry);
        continue;
      }
      working = result.article;
      entry.changes = result.changes;
      entry.markers = result.split.markers;
      entry.collapsed = result.split.collapsed;
      entry.identities = result.identities;
      expanded.push(...result.split.adjustments);
      originOf.delete(op.referenceId);
      op.resolutions.forEach((resolution, copy) => {
        const key = splitTargetKey(op.referenceId, copy);
        const keep = result.kept.find((candidate) => candidate.copy === copy);
        if (keep) originOf.set(keep.finalId, key);
        targets.set(key, {
          finalId: keep ? keep.finalId : null,
          fields: new Set(Object.keys(keep?.patch ?? {})),
          splitFrom: op.referenceId,
        });
      });
      planned.push(entry);
      continue;
    }

    if (op.action === "add_reference") {
      const present = references.find((reference) => patchApplied(reference, op.patch));
      if (present) {
        entry.status = "already_applied";
        entry.resolvedReferenceId = present.id;
        planned.push(entry);
        continue;
      }
      const candidate = { id: "", ...op.patch };
      const collision = references.find((reference) => identitiesMatch(reference, candidate));
      if (collision) {
        throw new RepairRefusal(
          "duplicate_identifier",
          `${slug}/${collision.id} already names the source this add_reference describes; cite [cite:${collision.id}] `
            + "or repair that reference instead of adding a second copy.",
          { duplicateIds: [collision.id] },
        );
      }
      if (op.referenceId !== undefined && references.some((reference) => reference.id === op.referenceId)) {
        throw new RepairRefusal(
          "reference_id_taken",
          `${slug} already holds a different reference under ${op.referenceId}. Name a free referenceId, or omit it `
            + "so the plan assigns the deterministic id.",
          { referenceId: op.referenceId },
        );
      }
      candidate.id = op.referenceId ?? nextReferenceId(candidate, references);
      assertValidReference(candidate);
      if (candidate.sourceType === LEGAL_SOURCE_TYPE) {
        assertOfficialLegalLink(slug, candidate, candidate.id, `would be added as ${LEGAL_SOURCE_TYPE}`);
      }
      entry.identity = await verifyWhenIdentified(slug, candidate, verifyIdentity, fetchImpl);
      working = { ...working, references: [...references, candidate] };
      for (const [field, value] of Object.entries(op.patch)) entry.changes.push({ field, before: null, after: value });
      entry.changes.push({ field: "reference", before: null, after: candidate.id });
      entry.resolvedReferenceId = candidate.id;
      const addedKey = `added:${candidate.id}`;
      originOf.set(candidate.id, addedKey);
      targets.set(addedKey, { finalId: candidate.id, fields: new Set(Object.keys(op.patch)) });
      planned.push(entry);
      continue;
    }

    if (op.action === "replace_reference") {
      if (index === -1) {
        const completed = references.find((reference) => patchApplied(reference, op.patch))
          ?? references.find((reference) => identitiesMatch(reference, op.patch));
        if (completed && countMarkers(working, currentId) === 0 && countMarkers(working, op.referenceId) === 0) {
          entry.status = "already_applied";
          entry.resolvedReferenceId = completed.id;
          planned.push(entry);
          continue;
        }
        throw new RepairRefusal("unknown_reference", `${slug} has no reference ${currentId}.`, { referenceId: currentId });
      }
      const live = references[index];
      if (patchApplied(live, op.patch)) {
        entry.status = "already_applied";
        planned.push(entry);
        continue;
      }
      if (mergedIds.has(op.referenceId)) {
        throw new RepairRefusal(
          "merged_reference_named",
          `${slug}/${op.referenceId} was merged into ${currentId} earlier in this manifest; name ${currentId} instead.`,
          { referenceId: op.referenceId, retainedId: currentId },
        );
      }
      const mismatches = expectMismatches(live, op.expect);
      if (mismatches.length > 0) {
        throw new RepairRefusal(
          "expect_mismatch",
          `${slug}/${currentId} differs from the manifest: ${mismatches
            .map((mismatch) => `${mismatch.field} is ${render(mismatch.live)}, manifest expects ${render(mismatch.expected)}`)
            .join("; ")}.`,
          { mismatches },
        );
      }
      const replacement = { id: currentId, ...op.patch };
      entry.droppedFields = Object.keys(live)
        .filter((field) => !["id", "supportStatus", "metadataProvenance"].includes(field) && !Object.hasOwn(op.patch, field));
      const legality = citedInLegality(working, currentId);
      const retained = op.mergeInto !== undefined
        ? references.find((reference) => reference.id === op.mergeInto)
        : references.find((reference, other) => other !== index && identitiesMatch(reference, replacement));

      if (op.mergeInto !== undefined || retained) {
        if (!retained || retained.id === currentId) {
          throw new RepairRefusal("merge_target_missing", `${slug} has no other reference ${op.mergeInto} to merge ${currentId} into.`);
        }
        if (!identitiesMatch(retained, replacement)) {
          throw new RepairRefusal(
            "merge_target_mismatch",
            `${retained.id} does not name the same source as the replacement for ${currentId}, so the markers cannot move to it.`,
          );
        }
        assertLegalityCitationsMovable(slug, working, currentId, retained);
        if (legality) assertOfficialLegalLink(slug, retained, currentId, "is cited in a legality field");
        entry.mergedIdentity = await verifyWhenIdentified(slug, replacement, verifyIdentity, fetchImpl);
        entry.mergedTitle = replacement.title;
        entry.identity = await verifyWhenIdentified(slug, retained, verifyIdentity, fetchImpl);
        working = { ...working, references: references.filter((reference) => reference.id !== currentId) };
        const repointed = repointMarkers(working, currentId, retained.id, { collapse: true });
        working = repointed.article;
        entry.markers = repointed.markers;
        entry.collapsed = repointed.collapsed;
        collapsed.push(...repointed.collapsed);
        entry.cutover = { from: currentId, to: retained.id, merged: true };
        entry.changes.push({ field: "id", before: currentId, after: retained.id });
        entry.resolvedReferenceId = retained.id;
        moveReference(op, currentId, originalId, retained.id, { merged: true });
        const splitFrom = targets.get(originalId)?.splitFrom;
        targets.set(originalId, { finalId: retained.id, fields: new Set(), merged: true, ...(splitFrom ? { splitFrom } : {}) });
        planned.push(entry);
        continue;
      }

      for (const [field, value] of Object.entries(op.patch)) {
        if (!sameFieldValue(field, live[field], value)) entry.changes.push({ field, before: live[field] ?? null, after: value });
      }
      const keepId = REFERENCE_ID_PATTERN.test(live.id) && !requiresIdCutover(live, replacement);
      if (!keepId) {
        replacement.id = nextReferenceId(replacement, references);
        entry.cutover = { from: currentId, to: replacement.id, reason: "replacement" };
        entry.changes.push({ field: "id", before: currentId, after: replacement.id });
      }
      assertValidReference(replacement);
      if (legality) assertLegalityCitationsMovable(slug, working, currentId, replacement);
      if (legality || replacement.sourceType === LEGAL_SOURCE_TYPE) {
        assertOfficialLegalLink(
          slug,
          replacement,
          currentId,
          legality ? "is cited in a legality field" : `would be marked ${LEGAL_SOURCE_TYPE}`,
        );
      }
      entry.identity = await verifyWhenIdentified(slug, replacement, verifyIdentity, fetchImpl);
      const nextReferences = references.slice();
      nextReferences[index] = replacement;
      working = { ...working, references: nextReferences };
      if (!keepId) {
        const repointed = repointMarkers(working, currentId, replacement.id);
        working = repointed.article;
        entry.markers = repointed.markers;
        moveReference(op, currentId, originalId, replacement.id);
      }
      entry.resolvedReferenceId = replacement.id;
      const target = targets.get(originalId) ?? { finalId: replacement.id, fields: new Set() };
      target.finalId = replacement.id;
      for (const field of [...REFERENCE_PATCH_FIELDS, ...Object.keys(live), ...Object.keys(replacement)]) target.fields.add(field);
      targets.set(originalId, target);
      planned.push(entry);
      continue;
    }

    if (index === -1) {
      if (op.action === "remove_reference" && countMarkers(working, currentId) === 0) {
        entry.status = "already_applied";
        entry.resolvedReferenceId = null;
        planned.push(entry);
        continue;
      }
      const retained = op.mergeInto ? references.find((reference) => reference.id === op.mergeInto) : null;
      const completed = op.action === "remove_reference"
        ? null
        : op.mergeInto
          ? (retained && patchApplied(retained, identifierPatch(op.patch)) ? retained : null)
          : findCompletedCutover(references, op);
      if (completed && countMarkers(working, op.referenceId) === 0) {
        entry.status = "already_applied";
        entry.resolvedReferenceId = completed.id;
        planned.push(entry);
        continue;
      }
      throw new RepairRefusal("unknown_reference", `${slug} has no reference ${currentId}.`, { referenceId: currentId });
    }

    const live = references[index];
    if (op.action !== "remove_reference" && patchApplied(live, op.patch)) {
      entry.status = "already_applied";
      planned.push(entry);
      continue;
    }

    if (mergedIds.has(op.referenceId)) {
      throw new RepairRefusal(
        "merged_reference_named",
        `${slug}/${op.referenceId} was merged into ${currentId} earlier in this manifest, so this operation would change `
          + `${currentId}. Name ${currentId} in the operation to change the retained reference.`,
        { referenceId: op.referenceId, retainedId: currentId },
      );
    }

    const mismatches = expectMismatches(live, op.expect);
    if (mismatches.length > 0) {
      throw new RepairRefusal(
        "expect_mismatch",
        `${slug}/${currentId} differs from the manifest: ${mismatches
          .map((mismatch) => `${mismatch.field} is ${render(mismatch.live)}, manifest expects ${render(mismatch.expected)}`)
          .join("; ")}.`,
        { mismatches },
      );
    }

    if (op.action === "replace_identifier" && Object.hasOwn(op.patch, "url") && !identifierLinkKind(live.url)) {
      throw new RepairRefusal(
        "url_not_identifier_link",
        `${slug}/${currentId} links to ${render(live.url)}, which is not a doi.org or PubMed link. replace_identifier `
          + "may replace only an identifier link; change any other link with update_url.",
        { referenceId: currentId, url: live.url ?? null },
      );
    }

    if (op.action === "remove_reference") {
      const removal = removeMarkers(working, currentId);
      if (removal.orphaned.length > 0) {
        throw new RepairRefusal(
          "claim_would_lose_last_citation",
          `Removing ${currentId} leaves a claim uncited at ${removal.orphaned.map((spot) => spot.fieldPath).join(", ")}.`,
          { orphaned: removal.orphaned },
        );
      }
      working = { ...removal.article, references: references.filter((reference) => reference.id !== currentId) };
      entry.markers = removal.markers;
      entry.resolvedReferenceId = null;
      entry.changes.push({ field: "reference", before: currentId, after: null });
      if (!originalReferences.some((reference) => reference.id === currentId)) {
        expanded.push(...removal.markers.map((marker) => ({ fieldPath: marker.fieldPath, count: -marker.count })));
      }
      removedIds.push(currentId);
      originOf.delete(currentId);
      const splitFrom = targets.get(originalId)?.splitFrom;
      targets.set(originalId, { finalId: null, fields: new Set(), ...(splitFrom ? { splitFrom } : {}) });
      planned.push(entry);
      continue;
    }

    const patched = { ...live };
    for (const [field, value] of Object.entries(op.patch)) {
      if (sameFieldValue(field, live[field], value)) continue;
      entry.changes.push({ field, before: live[field] ?? null, after: value });
      patched[field] = value;
    }

    const duplicates = references
      .filter((reference, other) => other !== index)
      .map((reference) => ({ reference, shared: sharedIdentifiers(reference, patched) }))
      .filter((match) => match.shared.length > 0);

    if (op.mergeInto !== undefined) {
      const retained = references.find((reference) => reference.id === op.mergeInto);
      if (!retained || retained.id === currentId) {
        throw new RepairRefusal("merge_target_missing", `${slug} has no other reference ${op.mergeInto} to merge ${currentId} into.`);
      }
      if (sharedIdentifiers(retained, patched).length === 0 || !patchApplied(retained, identifierPatch(op.patch))) {
        throw new RepairRefusal(
          "merge_target_mismatch",
          `${op.mergeInto} does not already carry every patched identifier, so ${currentId} cannot merge into it.`,
        );
      }
      assertLegalityCitationsMovable(slug, working, currentId, retained);
      const mergedResult = await verifyIdentity(patched, fetchImpl ? { fetchImpl } : {});
      entry.mergedIdentity = identitySummary(mergedResult);
      entry.mergedTitle = typeof patched.title === "string" ? patched.title.trim() : "";
      if (entry.mergedIdentity.status !== "verified") {
        throw identityRefusal(
          slug,
          patched,
          entry.mergedIdentity,
          `, so its markers cannot move to ${retained.id}; the patched identifiers must name the paper its own title names`,
        );
      }
      const result = await verifyIdentity(retained, fetchImpl ? { fetchImpl } : {});
      entry.identity = identitySummary(result);
      if (entry.identity.status !== "verified") throw identityRefusal(slug, retained, entry.identity);
      working = { ...working, references: references.filter((reference) => reference.id !== currentId) };
      const repointed = repointMarkers(working, currentId, retained.id, { collapse: true });
      working = repointed.article;
      entry.markers = repointed.markers;
      entry.collapsed = repointed.collapsed;
      collapsed.push(...repointed.collapsed);
      entry.cutover = { from: currentId, to: retained.id, merged: true };
      entry.changes.push({ field: "id", before: currentId, after: retained.id });
      entry.resolvedReferenceId = retained.id;
      moveReference(op, currentId, originalId, retained.id, { merged: true });
      const splitFrom = targets.get(originalId)?.splitFrom;
      targets.set(originalId, { finalId: retained.id, fields: new Set(), merged: true, ...(splitFrom ? { splitFrom } : {}) });
      planned.push(entry);
      continue;
    }
    if (duplicates.length > 0) {
      const [first] = duplicates;
      throw new RepairRefusal(
        "duplicate_identifier",
        `${first.reference.id} already carries ${first.shared.join(" and ")}. Add "mergeInto": "${first.reference.id}" `
          + `to move ${currentId}'s markers to it instead of creating a second copy.`,
        { duplicateIds: duplicates.map((match) => match.reference.id) },
      );
    }

    if (Object.hasOwn(op.patch, "sourceType") && !sameValue(live.sourceType, op.patch.sourceType)) {
      assertOfficialLegalLink(slug, patched, currentId, `would be marked ${LEGAL_SOURCE_TYPE}`);
    }
    if (op.action === "update_url" && citingFields(working, currentId).some((fieldPath) => LEGALITY_CITATION_FIELD.test(fieldPath))) {
      assertOfficialLegalLink(slug, patched, currentId, "is cited in a legality field");
    }

    const identityCutover = requiresIdCutover(live, patched);
    const cutover = identityCutover || !REFERENCE_ID_PATTERN.test(live.id);
    if (cutover) {
      const nextId = nextReferenceId(patched, references);
      patched.id = nextId;
      entry.cutover = { from: currentId, to: nextId, reason: identityCutover ? "identity" : "invalid_id" };
      entry.changes.push({ field: "id", before: currentId, after: nextId });
    }

    const normalized = normalizeIncomingReference(patched);
    if (normalized.ok === false) {
      throw new RepairRefusal("invalid_reference", `${patched.id}: ${normalized.reason}`);
    }
    const equivalent = references.find((reference, other) => (
      other !== index
      && haveCompatibleReferenceIdentity(reference, patched)
      && referenceIdentitiesOverlap(reference, patched)
    ));
    if (equivalent) {
      throw new RepairRefusal(
        "identity_collision",
        `${patched.id} would share an identifier with ${equivalent.id}; merge them by hand instead.`,
        { canonicalId: equivalent.id },
      );
    }

    if (cutover) assertLegalityCitationsMovable(slug, working, currentId, patched);
    const result = await verifyIdentity(patched, fetchImpl ? { fetchImpl } : {});
    entry.identity = identitySummary(result);
    assertIdentityAccepted(slug, patched, entry.identity);

    const nextReferences = references.slice();
    nextReferences[index] = patched;
    working = { ...working, references: nextReferences };
    if (cutover) {
      const repointed = repointMarkers(working, currentId, patched.id);
      working = repointed.article;
      entry.markers = repointed.markers;
      moveReference(op, currentId, originalId, patched.id);
    }
    entry.resolvedReferenceId = patched.id;

    const target = targets.get(originalId) ?? { finalId: patched.id, fields: new Set() };
    target.finalId = patched.id;
    for (const field of Object.keys(op.patch)) target.fields.add(field);
    targets.set(originalId, target);
    planned.push(entry);
  }

  for (const target of targets.values()) {
    if (target.finalId === null || target.merged) continue;
    assertUrlNamesSameRecord(slug, working.references.find((reference) => reference.id === target.finalId));
  }
  for (const entry of planned) {
    if (entry.action !== "patch_prose_claim" || entry.status !== "apply") continue;
    const [change] = entry.changes;
    const check = proseClaimCheck(readFieldPath(working, parseFieldPath(entry.fieldPath)), change.before, change.after);
    if (check.ok) continue;
    throw new RepairRefusal(
      "prose_patch_overwritten",
      `${slug}.${entry.fieldPath}: operation ${entry.position} would not survive the rest of the manifest (${check.detail}). `
        + "A later operation rewrote or re-pointed its text; patch each claim once, after the reference operations it cites.",
      { fieldPath: entry.fieldPath, position: entry.position, detail: check.detail },
    );
  }
  const changed = planned.some((entry) => entry.status === "apply");
  const prose = assertProseInvariant(before, working, {
    removedIds,
    collapsed,
    expanded,
    proseFields: [...proseFields],
    legacyRemovals,
  });
  assertNoDanglingMarkers(working, originalReferences, proseFields);
  assertRewrittenLegalityCitesGovernment(slug, before, working);
  const deduplicatedReferenceIds = Object.create(null);
  for (const target of targets.values()) {
    if (!target.splitFrom || target.finalId === null) continue;
    const finalIds = Object.hasOwn(deduplicatedReferenceIds, target.splitFrom)
      ? deduplicatedReferenceIds[target.splitFrom]
      : [];
    if (!finalIds.includes(target.finalId)) finalIds.push(target.finalId);
    deduplicatedReferenceIds[target.splitFrom] = finalIds;
  }
  let serverReferences = [];
  if (changed) {
    let validated;
    try {
      validated = validateArticleChange(before, working, true);
    } catch (error) {
      throw new RepairRefusal("server_validation", error?.message ?? String(error));
    }
    const finalIds = new Set([
      ...planned.map((entry) => entry.resolvedReferenceId).filter(Boolean),
      ...Object.values(deduplicatedReferenceIds).flat(),
    ]);
    serverReferences = (Array.isArray(validated.references) ? validated.references : [])
      .filter((reference) => finalIds.has(reference.id))
      .map((reference) => ({
        id: reference.id,
        supportStatus: reference.supportStatus ?? null,
        metadataProvenance: reference.metadataProvenance ?? [],
      }));
  }
  const references = assertOnlyTargetedReferencesChanged(
    originalReferences,
    Array.isArray(working.references) ? working.references : [],
    targets,
  );
  const referenceIdRemap = Object.fromEntries(
    [...idRemap.entries()].filter(([from, to]) => from !== to && originalReferences.some((reference) => reference.id === from)),
  );

  return {
    slug,
    batchId: manifest.batchId,
    scope: manifest.scope,
    changed,
    operations: planned,
    articleAfter: working,
    referenceIdRemap,
    deduplicatedReferenceIds,
    removedReferenceIds: removedIds,
    serverReferences,
    reviewReferenceIds: [...new Set(
      planned
        .filter((entry) => entry.status === "apply")
        .flatMap((entry) => [entry.referenceId, entry.cutover?.to, ...(entry.split?.to ?? [])].filter(Boolean)),
    )],
    proseFieldsEdited: [...proseFields],
    legacyCitationsPruned: legacyRemovals,
    invariants: {
      stringFieldsChecked: prose.stringFields,
      proseFieldsEdited: proseFields.size,
      referencesUntouched: references.untouched,
    },
    totals: {
      apply: planned.filter((entry) => entry.status === "apply").length,
      referencesAdded: appliedCount(planned, "add_reference"),
      referencesReplaced: appliedCount(planned, "replace_reference"),
      prosePatched: appliedCount(planned, "patch_prose_claim"),
      legacyPruned: Object.values(legacyRemovals).reduce((count, removed) => count + removed.length, 0),
      idsDeduplicated: appliedCount(planned, "deduplicate_reference_id"),
      copiesDropped: planned
        .filter((entry) => entry.status === "apply" && entry.split)
        .reduce((count, entry) => count + entry.split.dropped, 0),
      alreadyApplied: planned.filter((entry) => entry.status === "already_applied").length,
      cutovers: planned.filter((entry) => entry.cutover).length,
      markersRepointed: planned
        .filter((entry) => entry.status === "apply" && (entry.cutover || entry.split))
        .reduce((sum, entry) => sum + entry.markers.reduce((count, marker) => count + marker.count, 0), 0),
      markersCollapsed: [...collapsed, ...planned.filter((entry) => entry.split).flatMap((entry) => entry.collapsed)]
        .reduce((count, marker) => count + marker.count, 0),
      markersRemoved: planned
        .filter((entry) => entry.action === "remove_reference")
        .reduce((sum, entry) => sum + entry.markers.reduce((count, marker) => count + marker.count, 0), 0),
    },
  };
}

function appliedCount(planned, action) {
  return planned.filter((entry) => entry.status === "apply" && entry.action === action).length;
}

export function repairEntryLabel(entry) {
  if (entry.action === "patch_prose_claim") return entry.fieldPath;
  if (entry.action === "prune_legacy_citation") return `${entry.legacyField} ${entry.legacyUrl || "(empty url)"}`;
  if (entry.split) return `${entry.split.from} to ${entry.split.to.join(", ")}`;
  if (entry.cutover) return `${entry.cutover.from} to ${entry.cutover.to}`;
  return entry.referenceId ?? entry.resolvedReferenceId ?? "(new reference)";
}

function printSplit(entry, log) {
  log(`  split: ${entry.split.from} -> ${entry.split.to.join(", ")} (${entry.split.dropped} exact duplicate(s) dropped)`);
  for (const change of entry.changes) {
    const before = `${render(change.before.url)} ${render(change.before.title)}`;
    if (change.after === null) {
      log(`  ${change.field} ${before}: dropped as a duplicate`);
      continue;
    }
    const { id, ...patch } = change.after;
    const edits = Object.entries(patch).map(([field, value]) => `${field} -> ${render(value)}`).join(", ");
    log(`  ${change.field} ${before}: kept as ${id}${edits ? ` (${edits})` : ""}`);
  }
  if (entry.markers.length > 0) {
    log(
      `  markers re-pointed to [cite:${entry.split.to.join("][cite:")}]: `
        + entry.markers.map((marker) => `${marker.fieldPath} x${marker.count}`).join(", "),
    );
  } else {
    log("  markers re-pointed: none (the id is not cited in any article field)");
  }
  if (entry.collapsed.length > 0) {
    log(`  markers collapsed (adjacent copies of one kept id): ${entry.collapsed.map((marker) => `${marker.fieldPath} x${marker.count}`).join(", ")}`);
  }
  for (const { referenceId, identity } of entry.identities ?? []) {
    if (!identity) continue;
    const findings = identity.findings.map((finding) => `${finding.code} ${finding.field}`).join(", ");
    log(`  identity ${referenceId}: ${identity.status}${findings ? ` (${findings})` : ""}`);
  }
  if (entry.proof) log(`  proof: ${Object.entries(entry.proof).map(([key, value]) => `${key}=${render(value)}`).join("; ")}`);
}

export function printRepairPlan(plan, { log = console.log, source = null } = {}) {
  log(`PLAN ${plan.slug} batch=${plan.batchId} scope=${plan.scope}${source ? ` source=${source}` : ""}`);
  for (const entry of plan.operations) {
    const label = entry.action === "patch_prose_claim" || entry.action === "prune_legacy_citation"
      ? repairEntryLabel(entry)
      : entry.referenceId ?? "(new reference)";
    log(`OP ${entry.position} ${entry.action} ${label}: ${entry.status === "apply" ? "APPLY" : "ALREADY APPLIED, skipped"}`);
    if (entry.status !== "apply") {
      if (entry.resolvedReferenceId && entry.resolvedReferenceId !== entry.referenceId) {
        log(`  live reference id: ${entry.resolvedReferenceId}`);
      }
      continue;
    }
    if (entry.action === "add_reference") log(`  added as: ${entry.resolvedReferenceId}`);
    if (entry.split) {
      printSplit(entry, log);
      continue;
    }
    for (const change of entry.changes) {
      if (change.field === "id" || change.field === "reference") continue;
      log(`  ${change.field}: ${render(change.before)} -> ${render(change.after)}`);
    }
    if (entry.droppedFields?.length > 0) log(`  fields not carried into the replacement: ${entry.droppedFields.join(", ")}`);
    if (entry.cutover?.merged) {
      log(
        `  merge: ${entry.cutover.from} -> existing ${entry.cutover.to}, which already carries the patched identifiers `
          + `and keeps its own link; ${entry.cutover.from} is removed`,
      );
    } else if (entry.cutover) {
      const why = entry.cutover.reason === "invalid_id"
        ? `the stored id does not fit the ${REFERENCE_ID_MAX_LENGTH}-character reference id pattern`
        : entry.cutover.reason === "replacement"
          ? "the replacement names a different source than the stored id"
          : "the new identifiers conflict with the stored id";
      log(`  id cutover: ${entry.cutover.from} -> ${entry.cutover.to} (${why})`);
    }
    if (entry.markers.length > 0) {
      const verb = entry.action === "remove_reference" ? "markers removed" : "markers re-pointed";
      log(`  ${verb}: ${entry.markers.map((marker) => `${marker.fieldPath} x${marker.count}`).join(", ")}`);
    }
    if (entry.collapsed.length > 0) {
      log(
        `  markers collapsed (the claim already cites ${entry.cutover.to}): `
          + entry.collapsed.map((marker) => `${marker.fieldPath} x${marker.count}`).join(", "),
      );
    }
    if (entry.cutover && entry.markers.length === 0 && entry.collapsed.length === 0) {
      log("  markers re-pointed: none (the reference is not cited in any article field)");
    }
    if (entry.mergedIdentity) {
      log(`  merged reference identity: ${entry.mergedIdentity.status} (${entry.cutover.from} checked against the patched identifiers)`);
      log(`  merged reference title: ${entry.mergedTitle || "(none stored)"}`);
    }
    if (entry.identity) {
      const findings = entry.identity.findings.map((finding) => `${finding.code} ${finding.field}`).join(", ");
      log(`  identity: ${entry.identity.status}${findings ? ` (${findings})` : ""}`);
      const resolvedTitle = entry.identity.resolved?.doi?.title ?? entry.identity.resolved?.pmid?.title;
      if (resolvedTitle) log(`  resolved title: ${resolvedTitle}`);
    }
    if (entry.proof) {
      log(`  proof: ${Object.entries(entry.proof).map(([key, value]) => `${key}=${render(value)}`).join("; ")}`);
    }
  }
  log(
    `TOTALS: ${plan.totals.apply} apply, ${plan.totals.alreadyApplied} already applied, `
      + `${plan.totals.cutovers} id cutover(s), ${plan.totals.markersRepointed} marker(s) re-pointed, `
      + `${plan.totals.markersCollapsed} marker(s) collapsed, ${plan.totals.markersRemoved} marker(s) removed, `
      + `${plan.totals.referencesAdded} reference(s) added, ${plan.totals.referencesReplaced} replaced, `
      + `${plan.totals.prosePatched} prose patch(es), ${plan.totals.legacyPruned} legacy citation(s) pruned, `
      + `${plan.totals.idsDeduplicated} duplicated id(s) split, ${plan.totals.copiesDropped} duplicate copy(ies) dropped`,
  );
  const edited = plan.invariants.proseFieldsEdited;
  log(
    `INVARIANTS: prose unchanged in ${plan.invariants.stringFieldsChecked - edited} string field(s) with markers stripped`
      + `${edited > 0 ? ` (${edited} field(s) edited only by patch_prose_claim: ${plan.proseFieldsEdited.join(", ")})` : ""}; `
      + `${plan.invariants.referencesUntouched} untargeted reference(s) deep-equal in place`,
  );
  if (plan.changed) {
    log("SERVER: validateArticleChange accepts the repaired article");
    for (const reference of plan.serverReferences) {
      const provenance = reference.metadataProvenance.map((entry) => `${entry.kind}:${entry.source}`).join(", ") || "none";
      log(`  ${reference.id} stored with supportStatus=${reference.supportStatus}, metadataProvenance=${provenance}`);
    }
    log(
      `EVIDENCE: the publish transaction keeps every evidence row and marks needs_review each row that cites `
        + `${plan.reviewReferenceIds.join(", ")} or sits on a field whose markers changed.`,
    );
  }
}

function splitCheck(plan, entry, article, references) {
  const oldId = entry.split.from;
  const finalIds = plan.deduplicatedReferenceIds?.[oldId] ?? [];
  const planned = Array.isArray(plan.articleAfter?.references) ? plan.articleAfter.references : [];
  const counts = countIds(references);
  const problems = [];
  const expectedOld = finalIds.includes(oldId) ? 1 : 0;
  if ((counts.get(oldId) ?? 0) !== expectedOld) problems.push(`${counts.get(oldId) ?? 0} references under ${oldId}, expected ${expectedOld}`);
  for (const id of finalIds) {
    const stored = references.find((reference) => reference.id === id);
    const expected = planned.find((reference) => reference.id === id);
    if (!stored || counts.get(id) !== 1) {
      problems.push(`${id} ${stored ? "duplicated" : "missing"}`);
      continue;
    }
    const differing = ["url", "title", "sourceType"].filter((field) => !sameFieldValue(field, stored[field], expected?.[field]));
    if (differing.length > 0) problems.push(`${id} fields differ: ${differing.join(", ")}`);
  }
  for (const id of [oldId, ...finalIds]) {
    const storedMarkers = countMarkers(article, id);
    const plannedMarkers = countMarkers(plan.articleAfter, id);
    if (storedMarkers !== plannedMarkers) problems.push(`${id} cited ${storedMarkers} time(s), planned ${plannedMarkers}`);
  }
  return {
    referenceId: oldId,
    ok: problems.length === 0,
    detail: problems.length === 0 ? `split into ${finalIds.join(", ")}` : problems.join("; "),
  };
}

export function verifyRepairedReferences({ plan, article }) {
  const references = Array.isArray(article?.references) ? article.references : [];
  const byId = new Map(references.map((reference) => [reference.id, reference]));
  const checks = [];
  for (const entry of plan.operations) {
    if (entry.status !== "apply") continue;
    if (entry.action === "remove_reference") {
      checks.push({ referenceId: entry.referenceId, ok: !byId.has(entry.referenceId), detail: "removed" });
      continue;
    }
    if (entry.action === "patch_prose_claim") {
      const [change] = entry.changes;
      const stored = readFieldPath(article, parseFieldPath(entry.fieldPath) ?? []);
      checks.push({ fieldPath: entry.fieldPath, ...proseClaimCheck(stored, change.before, change.after) });
      continue;
    }
    if (entry.action === "deduplicate_reference_id") {
      checks.push(splitCheck(plan, entry, article, references));
      continue;
    }
    if (entry.action === "prune_legacy_citation") {
      const list = Array.isArray(article?.[entry.legacyField]) ? article[entry.legacyField] : [];
      const remaining = entry.changes.filter((change) => list.some((item) => sameValue(item, change.before))).length;
      checks.push({
        legacyField: entry.legacyField,
        url: entry.legacyUrl,
        ok: remaining === 0,
        detail: remaining === 0 ? "pruned" : `${remaining} pruned entr${remaining === 1 ? "y" : "ies"} still present`,
      });
      continue;
    }
    const repaired = byId.get(entry.resolvedReferenceId);
    const mismatched = entry.changes
      .filter((change) => change.field !== "id" && change.field !== "reference")
      .filter((change) => (
        !entry.cutover?.merged || (entry.action !== "replace_reference" && Object.hasOwn(IDENTIFIER_NORMALIZERS, change.field))
      ))
      .filter((change) => !sameFieldValue(change.field, repaired?.[change.field], change.after))
      .map((change) => change.field);
    const staleId = entry.cutover ? byId.has(entry.cutover.from) : false;
    checks.push({
      referenceId: entry.resolvedReferenceId,
      ok: Boolean(repaired) && mismatched.length === 0 && !staleId,
      detail: !repaired
        ? "missing"
        : staleId
          ? `old id ${entry.cutover.from} still present`
          : mismatched.length > 0
            ? `fields differ: ${mismatched.join(", ")}`
            : "matches plan",
    });
  }
  return { ok: checks.every((check) => check.ok), checks };
}
