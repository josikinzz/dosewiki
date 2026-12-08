import {
  deterministicReferenceId,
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
});

export const REPAIR_EXPECT_FIELDS = Object.freeze([
  ...new Set([
    ...REPAIR_ACTION_FIELDS.replace_identifier,
    ...REPAIR_ACTION_FIELDS.update_metadata,
    ...REPAIR_ACTION_FIELDS.update_url,
    "isbn",
  ]),
]);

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
    if (!nonEmptyString(op.referenceId)) fail(`${path}.referenceId`, "is required");
    if (!isRecord(op.expect) || Object.keys(op.expect).length === 0) {
      fail(`${path}.expect`, "must name at least one live reference value");
    } else {
      for (const field of Object.keys(op.expect)) {
        if (!REPAIR_EXPECT_FIELDS.includes(field)) fail(`${path}.expect.${field}`, "is not a checkable reference field");
      }
    }
    if (op.proof !== undefined && !isRecord(op.proof)) fail(`${path}.proof`, "must be an object when present");
    if (op.mergeInto !== undefined && (op.action !== "replace_identifier" || !nonEmptyString(op.mergeInto))) {
      fail(`${path}.mergeInto`, "is allowed only on replace_identifier and must name an existing reference id");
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

export function assertProseInvariant(before, after, { removedIds = [], collapsed = [] } = {}) {
  const removed = new Set(removedIds);
  const collapsedByField = new Map();
  for (const { fieldPath, count } of collapsed) {
    collapsedByField.set(fieldPath, (collapsedByField.get(fieldPath) ?? 0) + count);
  }
  const beforeLeaves = collectLeaves(before, "", null, new Map());
  const afterLeaves = collectLeaves(after, "", null, new Map());
  const paths = new Set([...beforeLeaves.keys(), ...afterLeaves.keys()]);
  let stringFields = 0;
  for (const path of paths) {
    const left = beforeLeaves.get(path);
    const right = afterLeaves.get(path);
    const label = path || "article";
    if (!left || !right || left.kind !== right.kind) {
      throw new RepairRefusal("prose_changed", `${label} changed shape.`, { fieldPath: label });
    }
    if (MARKER_SKIPPED_ROOTS.has(path.split(/[.[]/, 1)[0])) {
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

export function assertOnlyTargetedReferencesChanged(beforeReferences, afterReferences, targets) {
  const afterById = new Map(afterReferences.map((reference) => [reference.id, reference]));
  const beforeIds = new Set(beforeReferences.map((reference) => reference.id));
  const repairedIds = new Set(
    [...targets.values()].filter((target) => target.finalId !== null && !target.merged).map((target) => target.finalId),
  );
  const untargetedBefore = beforeReferences.filter((reference) => !targets.has(reference.id));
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
  for (const reference of beforeReferences) {
    const target = targets.get(reference.id);
    if (!target) continue;
    if (target.finalId === null) {
      if (afterById.has(reference.id)) {
        throw new RepairRefusal("reference_not_removed", `${reference.id} should be removed but remains.`);
      }
      continue;
    }
    const repaired = afterById.get(target.finalId);
    if (!repaired) throw new RepairRefusal("reference_missing", `${target.finalId} is missing after the repair.`);
    if (target.finalId !== reference.id && afterById.has(reference.id)) {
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

function assertNoDanglingMarkers(article, originalReferences) {
  const finalIds = new Set((Array.isArray(article.references) ? article.references : []).map((reference) => reference.id));
  const knownIds = new Set([...originalReferences.map((reference) => reference.id), ...finalIds]);
  const dangling = [];
  const inspect = (ids, fieldPath) => {
    for (const id of ids) if (knownIds.has(id) && !finalIds.has(id)) dangling.push(`${fieldPath} [cite:${id}]`);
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
  const duplicateIds = new Map([...countIds(originalReferences)].filter(([, count]) => count > 1));

  for (const [position, op] of operations.entries()) {
    const references = Array.isArray(working.references) ? working.references : [];
    const currentId = idRemap.get(op.referenceId) ?? op.referenceId;
    const originalId = originOf.get(currentId) ?? currentId;
    const index = references.findIndex((reference) => reference.id === currentId);
    const entry = {
      position: position + 1,
      action: op.action,
      referenceId: op.referenceId,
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
    };

    for (const id of new Set([op.referenceId, currentId, op.mergeInto].filter(Boolean))) {
      if (!duplicateIds.has(id)) continue;
      throw new RepairRefusal(
        "duplicate_reference_id",
        `${slug} holds ${duplicateIds.get(id)} references under ${id}, so the repair cannot tell which one the operation `
          + "means or which markers belong to it. Give each its own id by hand first.",
        { referenceId: id, duplicateIds: [...duplicateIds.keys()] },
      );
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
      if (op.approvedBy !== "owner") {
        throw new RepairRefusal(
          "remove_requires_owner_approval",
          `Removing ${currentId} needs "approvedBy": "owner" on the manifest operation.`,
        );
      }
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
      removedIds.push(currentId);
      originOf.delete(currentId);
      targets.set(originalId, { finalId: null, fields: new Set() });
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
      for (const [original, mapped] of idRemap) if (mapped === currentId) mergedIds.add(original);
      mergedIds.add(op.referenceId).add(currentId).add(originalId);
      idRemap.set(op.referenceId, retained.id);
      for (const [original, mapped] of idRemap) {
        if (mapped === currentId) idRemap.set(original, retained.id);
      }
      originOf.delete(currentId);
      targets.set(originalId, { finalId: retained.id, fields: new Set(), merged: true });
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
      idRemap.set(op.referenceId, patched.id);
      for (const [original, mapped] of idRemap) {
        if (mapped === currentId) idRemap.set(original, patched.id);
      }
      originOf.delete(currentId);
      originOf.set(patched.id, originalId);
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
  const changed = planned.some((entry) => entry.status === "apply");
  const prose = assertProseInvariant(before, working, { removedIds, collapsed });
  assertNoDanglingMarkers(working, originalReferences);
  assertRewrittenLegalityCitesGovernment(slug, before, working);
  let serverReferences = [];
  if (changed) {
    let validated;
    try {
      validated = validateArticleChange(before, working, true);
    } catch (error) {
      throw new RepairRefusal("server_validation", error?.message ?? String(error));
    }
    const finalIds = new Set(planned.map((entry) => entry.resolvedReferenceId).filter(Boolean));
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
    removedReferenceIds: removedIds,
    serverReferences,
    reviewReferenceIds: [...new Set(
      planned
        .filter((entry) => entry.status === "apply")
        .flatMap((entry) => [entry.referenceId, entry.cutover?.to].filter(Boolean)),
    )],
    invariants: {
      stringFieldsChecked: prose.stringFields,
      referencesUntouched: references.untouched,
    },
    totals: {
      apply: planned.filter((entry) => entry.status === "apply").length,
      alreadyApplied: planned.filter((entry) => entry.status === "already_applied").length,
      cutovers: planned.filter((entry) => entry.cutover).length,
      markersRepointed: planned
        .filter((entry) => entry.cutover)
        .reduce((sum, entry) => sum + entry.markers.reduce((count, marker) => count + marker.count, 0), 0),
      markersCollapsed: collapsed.reduce((count, marker) => count + marker.count, 0),
      markersRemoved: planned
        .filter((entry) => entry.action === "remove_reference")
        .reduce((sum, entry) => sum + entry.markers.reduce((count, marker) => count + marker.count, 0), 0),
    },
  };
}

export function printRepairPlan(plan, { log = console.log, source = null } = {}) {
  log(`PLAN ${plan.slug} batch=${plan.batchId} scope=${plan.scope}${source ? ` source=${source}` : ""}`);
  for (const entry of plan.operations) {
    log(`OP ${entry.position} ${entry.action} ${entry.referenceId}: ${entry.status === "apply" ? "APPLY" : "ALREADY APPLIED, skipped"}`);
    if (entry.status !== "apply") {
      if (entry.resolvedReferenceId && entry.resolvedReferenceId !== entry.referenceId) {
        log(`  live reference id: ${entry.resolvedReferenceId}`);
      }
      continue;
    }
    for (const change of entry.changes) {
      if (change.field === "id") continue;
      log(`  ${change.field}: ${render(change.before)} -> ${render(change.after)}`);
    }
    if (entry.cutover?.merged) {
      log(
        `  merge: ${entry.cutover.from} -> existing ${entry.cutover.to}, which already carries the patched identifiers `
          + `and keeps its own link; ${entry.cutover.from} is removed`,
      );
    } else if (entry.cutover) {
      const why = entry.cutover.reason === "invalid_id"
        ? `the stored id does not fit the ${REFERENCE_ID_MAX_LENGTH}-character reference id pattern`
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
      + `${plan.totals.markersCollapsed} marker(s) collapsed, ${plan.totals.markersRemoved} marker(s) removed`,
  );
  log(
    `INVARIANTS: prose unchanged in ${plan.invariants.stringFieldsChecked} string field(s) with markers stripped; `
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
    const repaired = byId.get(entry.resolvedReferenceId);
    const mismatched = entry.changes
      .filter((change) => change.field !== "id")
      .filter((change) => !entry.cutover?.merged || Object.hasOwn(IDENTIFIER_NORMALIZERS, change.field))
      .filter((change) => !sameValue(repaired?.[change.field], change.after))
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
