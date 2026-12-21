import { PostgresError } from "../../lib/postgres/runtime/values"
import type { Doc } from "../../lib/postgres/runtime/dataModel"
import type { SubstanceArticle } from "../../src/schema";
import { substanceArticleStorageSchema } from "../../src/schema/substance/contract";
import { dosageRouteSchema, dosageSchema } from "../../src/schema/substance/dosage";
import { durationRouteSchema, durationSchema } from "../../src/schema/substance/duration";
import { legalitySchema, usStateLegalitySchema } from "../../src/schema/substance/legality";
import { countryLegalitySchema, referenceSchema, type CountryLegality, type Reference } from "../../src/schema/substance/shared";
import { stableStringify } from "../../lib/proposals/contentHash";
import { extractCitationTokens } from "../../lib/citations/citationTokens.mjs";
import { haveCompatibleReferenceIdentity, referenceIdentitiesOverlap } from "../../lib/citations/referenceIdentity.mjs";
import { MAX_ARTICLE_REFERENCES, normalizeIncomingReference } from "./articleReferenceWrites";
import { checkMolecularFormula } from "./molecularFormula";
import { isProjectionRecord as isRecord } from "../../src/data/projections/substanceProjectionCore";

export type ArticleDocument = Omit<Doc<"substanceIndex">, "_id" | "_creationTime">;
export function articleDocument(row: Doc<"substanceIndex">): ArticleDocument {
  const { _id: _id, _creationTime: _time, ...article } = row;
  return article;
}
export function sameArticleValue(left: unknown, right: unknown): boolean {
  if (left === right) return true;
  if (left == null || right == null) return left == null && right == null;
  if (typeof left !== typeof right || typeof left !== "object") return false;
  if (Array.isArray(left)) {
    if (!Array.isArray(right) || left.length !== right.length) return false;
    for (let index = 0; index < left.length; index += 1) {
      if (!sameArticleValue(left[index], right[index])) return false;
    }
    return true;
  }
  if (Array.isArray(right)) return false;
  const a = left as Record<string, unknown>;
  const b = right as Record<string, unknown>;
  let aCount = 0;
  for (const key in a) {
    if (!Object.prototype.hasOwnProperty.call(a, key)) continue;
    const value = a[key];
    if (value === undefined) continue;
    aCount += 1;
    if (!Object.prototype.hasOwnProperty.call(b, key) || b[key] === undefined) return false;
    if (!sameArticleValue(value, b[key])) return false;
  }
  let bCount = 0;
  for (const key in b) {
    if (!Object.prototype.hasOwnProperty.call(b, key) || b[key] === undefined) continue;
    bCount += 1;
  }
  return aCount === bCount;
}
function same(left: unknown, right: unknown): boolean {
  return sameArticleValue(left, right);
}
export function articleChangePatch(before: ArticleDocument, after: ArticleDocument): Partial<ArticleDocument> {
  const patch: Partial<ArticleDocument> = {};
  for (const key of new Set([...Object.keys(before), ...Object.keys(after)])) {
    if (!same(before[key], after[key])) patch[key] = after[key];
  }
  return patch;
}
export function articleConflict(message = "Published content changed. Your draft is preserved; reload and reconcile before trying again."): never {
  throw new PostgresError({ code: "ARTICLE_CONFLICT", message });
}
export type ArticleIssueSeverity = "error" | "warning";
export type ArticleIssueReference = { index: number; number: number; id: string; label: string };
export type ArticleChangeIssue = { path: string; message: string; severity: ArticleIssueSeverity; reference?: ArticleIssueReference };
export type ArticleChangeOptions = { baseArticle?: ArticleDocument | null; tolerateWarnings?: boolean };
export type ArticleChangeCheck = { article: ArticleDocument; issues: ArticleChangeIssue[] };

const REFERENCE_LABEL_LENGTH = 80;
function clip(text: string, length: number): string {
  return text.length > length ? `${text.slice(0, length - 1).trimEnd()}…` : text;
}
export function referenceIssueLabel(index: number, reference: unknown): string {
  const entry = isRecord(reference) ? reference : {};
  const title = typeof entry.title === "string" ? entry.title.trim() : "";
  if (title) return `Reference #${index + 1} ("${clip(title, REFERENCE_LABEL_LENGTH)}")`;
  const url = typeof entry.url === "string" ? entry.url.trim().replace(/^https?:\/\/(www\.)?/i, "") : "";
  if (url) return `Reference #${index + 1} (${clip(url, REFERENCE_LABEL_LENGTH)})`;
  const id = typeof entry.id === "string" ? entry.id.trim() : "";
  return id ? `Reference #${index + 1} (${clip(id, REFERENCE_LABEL_LENGTH)})` : `Reference #${index + 1}`;
}
function referenceIssue(index: number, reference: unknown, message: string, severity: ArticleIssueSeverity, field = ""): ArticleChangeIssue {
  const id = isRecord(reference) && typeof reference.id === "string" ? reference.id : "";
  return { path: `references[${index}]${field}`, message, severity, reference: { index, number: index + 1, id, label: referenceIssueLabel(index, reference) } };
}
export function describeArticleChangeIssue(issue: ArticleChangeIssue): string {
  return issue.reference ? `${issue.reference.label}: ${issue.message}` : issue.message;
}
export function articleIssueLine(issue: ArticleChangeIssue): string {
  return `${issue.path}: ${describeArticleChangeIssue(issue)}`;
}
function invalidArticle(issues: ArticleChangeIssue[]): PostgresError {
  return new PostgresError({ code: "ARTICLE_INVALID", message: issues.map(articleIssueLine).join("\n"), path: issues[0].path, issues });
}
function invalid(path: string, message: string): never {
  throw invalidArticle([{ path, message, severity: "error" }]);
}
function thrownIssues(failure: unknown): ArticleChangeIssue[] | null {
  if (!(failure instanceof PostgresError) || !isRecord(failure.data) || failure.data.code !== "ARTICLE_INVALID") return null;
  return Array.isArray(failure.data.issues) ? failure.data.issues as ArticleChangeIssue[] : null;
}
function capture(issues: ArticleChangeIssue[], run: () => void): boolean {
  try { run(); return true; }
  catch (failure) {
    const found = thrownIssues(failure);
    if (!found) throw failure;
    issues.push(...found);
    return false;
  }
}
type FieldSchema = { safeParse: (value: unknown) => { success: boolean; data?: unknown; error?: { issues: { path: PropertyKey[]; message: string }[] } } };
function parseChanged(schema: FieldSchema, before: unknown, value: unknown, path: string): unknown {
  if (same(before, value)) return before;
  const parsed = schema.safeParse(value);
  if (!parsed.success) invalid(path, parsed.error!.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`).join("; "));
  const old = schema.safeParse(before);
  return old.success && same(old.data, parsed.data) ? before : parsed.data;
}
function changedRecord(before: unknown, value: unknown, schema: FieldSchema, path: string): Record<string, unknown> {
  if (!isRecord(value)) invalid(path, "Use keyed entries with stable identities.");
  const old = isRecord(before) ? before : {};
  const next: Record<string, unknown> = {};
  for (const [key, entry] of Object.entries(value)) {
    if (!key.trim()) invalid(path, "Entry identity is required.");
    next[key] = parseChanged(schema, old[key], entry, `${path}.${key}`);
  }
  return next;
}
function parseSection(key: string, before: unknown, value: unknown, schema: FieldSchema): unknown {
  if (same(before, value)) return before;
  if (key === "references" && Array.isArray(value)) {
    const old = Array.isArray(before) ? before : [];
    const oldById = new Map<unknown, unknown>();
    for (const entry of old) {
      const id = entry?.id;
      if (!oldById.has(id)) oldById.set(id, entry);
    }
    return value.map((reference, index) => parseChanged(referenceSchema, oldById.get(reference?.id), reference, `references[${index}]`));
  }
  if ((key === "dosage" || key === "duration") && isRecord(value) && Array.isArray(value.routes)) {
    const old = isRecord(before) ? before : {};
    const oldRoutes = Array.isArray(old.routes) ? old.routes : [];
    const routeSchema = key === "dosage" ? dosageRouteSchema : durationRouteSchema;
    const next: Record<string, unknown> = {
      routes: value.routes.map((route, index) => parseChanged(routeSchema, oldRoutes.find((entry) => entry?.route === route?.route), route, `${key}.routes[${index}]`)),
    };
    const fields = key === "dosage" ? dosageSchema.shape : durationSchema.shape;
    for (const [field, fieldSchema] of Object.entries(fields)) {
      if (field !== "routes") next[field] = parseChanged(fieldSchema, old[field], value[field], `${key}.${field}`);
    }
    return next;
  }
  if (key === "legality" && isRecord(value)) {
    const old = isRecord(before) ? before : {};
    const next: Record<string, unknown> = {};
    for (const [field, fieldSchema] of Object.entries(legalitySchema.shape)) {
      if (same(old[field], value[field])) { if (value[field] !== undefined) next[field] = old[field]; continue; }
      if (field === "countries") next[field] = changedRecord(old[field], value[field], countryLegalitySchema, "legality.countries");
      else if (field === "usStates" && value[field] !== undefined) next[field] = changedRecord(old[field], value[field], usStateLegalitySchema, "legality.usStates");
      else {
        const parsed = parseChanged(fieldSchema, old[field], value[field], `legality.${field}`);
        if (parsed !== undefined) next[field] = parsed;
      }
    }
    return next;
  }
  return parseChanged(schema, before, value, key);
}
function walk(value: unknown, before: unknown, path: string, visit: (value: unknown, before: unknown, path: string) => void) {
  visit(value, before, path);
  if (Array.isArray(value)) value.forEach((entry, index) => walk(entry, Array.isArray(before) ? before[index] : undefined, `${path}[${index}]`, visit));
  else if (isRecord(value)) for (const [key, entry] of Object.entries(value)) walk(entry, isRecord(before) ? before[key] : undefined, path ? `${path}.${key}` : key, visit);
}
function validateChangedRanges(value: unknown, before: unknown, path: string, duration: boolean, issues: ArticleChangeIssue[]) {
  walk(value, before, path, (range, old, field) => {
    if (!isRecord(range) || !("min" in range) || !("max" in range) || !("unit" in range) || same(range, old)) return;
    capture(issues, () => {
    const { min, max, unit } = range as { min: number | null; max: number | null; unit: string };
    if ((min !== null && (!Number.isFinite(min) || min < 0)) || (max !== null && (!Number.isFinite(max) || max < 0))) invalid(field, "Bounds must be finite non-negative numbers or empty.");
    if (min !== null && max !== null && min > max) invalid(field, "Minimum cannot exceed maximum.");
    if ((min !== null || max !== null) && !unit.trim()) invalid(`${field}.unit`, "A populated range needs a unit.");
    if (duration && (min !== null || max !== null) && !/^(s|sec|secs|second|seconds|min|mins|minute|minutes|h|hr|hrs|hour|hours|d|day|days|week|weeks)$/i.test(unit.trim())) invalid(`${field}.unit`, "Duration requires a time unit, not a dose unit.");
    });
  });
}

const DOSE_TIER_ORDER = ["threshold", "light", "moderate", "strong", "heavy"] as const;
type DoseTiers = SubstanceArticle["dosage"]["routes"][number]["dose_ranges"];
function validateDoseLadder(tiers: DoseTiers, path: string) {
  const populated = DOSE_TIER_ORDER.flatMap((tier) => {
    const range = tiers[tier];
    return range && (range.min !== null || range.max !== null) ? [{ tier, low: range.min ?? range.max!, high: range.max ?? range.min! }] : [];
  });
  for (let index = 1; index < populated.length; index += 1) {
    const lower = populated[index - 1];
    const higher = populated[index];
    if (lower.high > higher.low) invalid(`${path}.${higher.tier}`, `The ${lower.tier} tier reaches ${lower.high}, above where the ${higher.tier} tier starts (${higher.low}). Each tier must start at or above the end of the tier below it.`);
  }
}

function referenceList(value: unknown): Reference[] {
  return (Array.isArray(value) ? value : []) as Reference[];
}
function parseReferences(before: unknown, value: unknown, issues: ArticleChangeIssue[], malformed: Set<number>): unknown {
  if (same(before, value) || !Array.isArray(value)) return parseSection("references", before, value, substanceArticleStorageSchema.shape.references);
  const old = Array.isArray(before) ? before : [];
  const oldById = new Map<unknown, unknown>();
  for (const entry of old) {
    const id = entry?.id;
    if (!oldById.has(id)) oldById.set(id, entry);
  }
  return value.map((reference, index) => {
    try {
      return parseChanged(referenceSchema, oldById.get(reference?.id), reference, `references[${index}]`);
    } catch (failure) {
      const found = thrownIssues(failure);
      if (!found) throw failure;
      malformed.add(index);
      const detail = found.map((issue) => issue.message).join("; ");
      issues.push(referenceIssue(index, reference, `That source is not a valid reference entry (${detail}).`, "error"));
      return reference;
    }
  });
}

export function checkArticleChange(before: ArticleDocument, input: unknown, publication = true, restoring = false, options: ArticleChangeOptions = {}): ArticleChangeCheck {
  const issues: ArticleChangeIssue[] = [];
  if (!isRecord(input)) return { article: before, issues: [{ path: "article", message: "An article document is required.", severity: "error" }] };
  const article = { ...before };
  const malformed = new Set<number>();
  for (const [key, schema] of Object.entries(substanceArticleStorageSchema.shape)) {
    capture(issues, () => {
      const value = key === "references" ? parseReferences(before[key], input[key], issues, malformed) : parseSection(key, before[key], input[key], schema);
      if (value === undefined) delete article[key]; else article[key] = value;
    });
  }
  if (article.id !== before.id || article.slug !== before.slug) issues.push({ path: "identity", message: "Article id and slug cannot change in a contextual edit.", severity: "error" });
  if (!same(article.editorial_review, before.editorial_review)) issues.push({ path: "editorial_review", message: "Review status and flags belong to the review workbench, not a content edit.", severity: "error" });
  if (!same(article.title, before.title) && !article.title.trim()) issues.push({ path: "title", message: "A canonical substance name is required.", severity: "error" });
  const references = referenceList(article.references);
  const oldReferences = referenceList(before.references);
  const baseReferences = options.baseArticle && options.baseArticle !== before ? referenceList(options.baseArticle.references) : [];
  const comparable = (index: number) => !malformed.has(index) && isRecord(references[index]);
  const referencesChanged = !same(references, oldReferences);
  if (referencesChanged && references.length > MAX_ARTICLE_REFERENCES) issues.push({ path: "references", message: `Keep at most ${MAX_ARTICLE_REFERENCES} sources per article.`, severity: "error" });
  const ids = new Set(references.map((reference) => (isRecord(reference) ? reference.id : undefined)));
  const oldIds = new Set(oldReferences.map((reference) => reference.id));
  const knownIds = new Set([...oldIds, ...baseReferences.map((reference) => reference?.id)]);
  const integrity: ArticleIssueSeverity = publication ? "error" : "warning";
  if (referencesChanged) {
    const matchedOld = new Uint8Array(oldReferences.length);
    const matchedNew = new Uint8Array(references.length);
    const minLen = Math.min(oldReferences.length, references.length);
    for (let index = 0; index < minLen; index += 1) {
      if (comparable(index) && same(oldReferences[index], references[index])) {
        matchedOld[index] = 1;
        matchedNew[index] = 1;
      }
    }
    const unchangedReferenceCounts = new Map<string, number>();
    for (let index = 0; index < oldReferences.length; index += 1) {
      if (matchedOld[index]) continue;
      const key = stableStringify(oldReferences[index]);
      unchangedReferenceCounts.set(key, (unchangedReferenceCounts.get(key) ?? 0) + 1);
    }
    let baseKeys: Set<string> | null = null;
    const oldById = new Map<string, Reference>();
    for (const entry of oldReferences) {
      if (!oldById.has(entry.id)) oldById.set(entry.id, entry);
    }
    const comparableIdCounts = new Map<string, number>();
    for (let index = 0; index < references.length; index += 1) {
      if (!comparable(index)) continue;
      const id = references[index].id;
      comparableIdCounts.set(id, (comparableIdCounts.get(id) ?? 0) + 1);
    }
    for (const [index, ref] of references.entries()) {
      if (matchedNew[index] || !comparable(index)) continue;
      if (unchangedReferenceCounts.size > 0) {
        const key = stableStringify(ref);
        const unchangedCount = unchangedReferenceCounts.get(key) ?? 0;
        if (unchangedCount > 0) {
          unchangedReferenceCounts.set(key, unchangedCount - 1);
          continue;
        }
        if (baseReferences.length > 0) {
          baseKeys ??= new Set(baseReferences.map((entry) => stableStringify(entry)));
          if (baseKeys.has(key)) continue;
        }
      } else if (baseReferences.length > 0) {
        baseKeys ??= new Set(baseReferences.map((entry) => stableStringify(entry)));
        if (baseKeys.has(stableStringify(ref))) continue;
      }
      const old = oldById.get(ref.id);
      const normalized = normalizeIncomingReference(ref, { tolerate: ["citationId", "title"] });
      if (normalized.ok === false) {
        for (const problem of normalized.problems) issues.push(referenceIssue(index, ref, problem.reason, "error"));
        continue;
      }
      for (const problem of normalized.tolerated) {
        if (problem.kind === "citationId" && knownIds.has(ref.id)) continue;
        issues.push(referenceIssue(index, ref, problem.reason, "warning", problem.kind === "citationId" ? ".id" : `.${problem.kind}`));
      }
      if ((comparableIdCounts.get(ref.id) ?? 0) > 1) issues.push(referenceIssue(index, ref, "Use a unique stable reference ID.", integrity, ".id"));
      if (old && !haveCompatibleReferenceIdentity(old, ref)) issues.push(referenceIssue(index, ref, "This ID already names another source. Add a new reference ID instead.", integrity, ".id"));
      const equivalent = references.find((entry, other) => other !== index && comparable(other) && entry.id !== ref.id && haveCompatibleReferenceIdentity(entry, ref) && referenceIdentitiesOverlap(entry, ref));
      if (equivalent) issues.push(referenceIssue(index, ref, `Keep canonical source ID ${equivalent.id}.`, integrity, ".id"));
      if (!restoring) {
        let previousSource = old;
        if (!previousSource) {
          for (const candidate of oldReferences) {
            if (ids.has(candidate.id) || !haveCompatibleReferenceIdentity(candidate, ref) || !referenceIdentitiesOverlap(candidate, ref)) continue;
            if (previousSource) { previousSource = undefined; break; }
            previousSource = candidate;
          }
        }
        references[index] = { ...normalized.reference, metadataProvenance: previousSource?.metadataProvenance ?? normalized.reference.metadataProvenance };
      }
    }
  }
  if (publication) {
    let removedAnyId = false;
    for (const id of oldIds) {
      if (!ids.has(id)) { removedAnyId = true; break; }
    }
    const walkCitations = (value: unknown, old: unknown, path: string) => {
      if (path.startsWith("references") || path.startsWith("editorial_review") || path.startsWith("section_gaps")) return;
      if (!removedAnyId && value === old && path !== "") return;
      if (typeof value === "string") {
        const changed = !same(value, old);
        for (const token of extractCitationTokens(value)) {
          if (!ids.has(token.id) && (changed || oldIds.has(token.id))) issues.push({ path, message: `Citation ${token.id} has no reference. Add the source or remove its marker.`, severity: "warning" });
        }
        return;
      }
      if (Array.isArray(value)) {
        if (path.endsWith("reference_ids")) {
          const changed = !same(value, old);
          for (const id of value) {
            if (!ids.has(id) && (changed || oldIds.has(id))) issues.push({ path, message: `Reference ${id} does not exist.`, severity: "warning" });
          }
          return;
        }
        value.forEach((entry, index) => walkCitations(entry, Array.isArray(old) ? old[index] : undefined, `${path}[${index}]`));
      } else if (isRecord(value)) {
        for (const [key, entry] of Object.entries(value)) walkCitations(entry, isRecord(old) ? old[key] : undefined, path ? `${path}.${key}` : key);
      }
    };
    walkCitations(article, before, "");
  }
  for (const section of ["dosage", "duration"] as const) {
    if (same(before[section], article[section])) continue;
    const routes = article[section].routes as Array<{ route: string }>;
    const oldRoutes = (Array.isArray(before[section]?.routes) ? before[section].routes : []) as Array<{ route: string }>;
    for (const [index, route] of routes.entries()) {
      const old = oldRoutes.find((entry) => entry.route === route.route);
      if (same(old, route)) continue;
      capture(issues, () => {
        const key = route.route.trim().toLowerCase();
        if (!key || routes.some((entry, other) => other !== index && entry.route.trim().toLowerCase() === key)) invalid(`${section}.routes[${index}].route`, "Name a distinct route of administration.");
        validateChangedRanges(route, old, `${section}.routes[${index}]`, section === "duration", issues);
        if (section === "dosage") {
          const tiers = (route as SubstanceArticle["dosage"]["routes"][number]).dose_ranges;
          const priorTiers = (old as SubstanceArticle["dosage"]["routes"][number])?.dose_ranges;
          if (!same(tiers, priorTiers)) {
            const units = new Set(Object.values(tiers).filter((range) => range.min !== null || range.max !== null).map((range) => range.unit.trim().replace(/μ/g, "µ").toLowerCase()));
            if (units.size > 1) invalid(`dosage.routes[${index}].dose_ranges`, "All populated tiers in one route must use the same unit. No automatic conversion is performed.");
            validateDoseLadder(tiers, `dosage.routes[${index}].dose_ranges`);
          }
        }
      });
    }
    if (section === "dosage") validateChangedRanges(article.dosage.plateau_dosing, before.dosage?.plateau_dosing, "dosage.plateau_dosing", false, issues);
  }
  const formula = article.identification?.molecular_formula;
  if (typeof formula === "string" && !same(formula, before.identification?.molecular_formula)) {
    const check = checkMolecularFormula(formula, article.identification?.smiles ?? "");
    if (check.ok === false) issues.push({ path: "identification.molecular_formula", message: check.reason, severity: "error" });
  }
  if (publication && !same(article.legality?.countries, before.legality?.countries)) {
    const countries = article.legality.countries as Record<string, CountryLegality>;
    for (const [country, entry] of Object.entries(countries)) {
      if (same(before.legality?.countries?.[country], entry)) continue;
      capture(issues, () => validateCountryChange(country, entry, before.legality?.countries?.[country], references));
    }
  }
  return { article: restoring ? input as ArticleDocument : article, issues };
}

function validateCountryChange(country: string, entry: CountryLegality, previous: CountryLegality | undefined, references: Reference[]) {
  const path = `legality.countries.${country}`;
  if (!entry.status.trim() || !entry.canonicalStatus) invalid(`${path}.canonicalStatus`, "Choose the canonical legal status.");
  const classificationChanged = entry.status !== previous?.status
    || entry.canonicalStatus !== previous?.canonicalStatus
    || entry.designation !== previous?.designation
    || entry.citationNeeded !== previous?.citationNeeded;
  if (!entry.instrument?.trim()) invalid(`${path}.instrument`, "Name the legal instrument.");
  let hasSources = false;
  for (const field of ["status", "notes", "instrument"] as const) {
    const sources = extractCitationTokens(entry[field] ?? "");
    hasSources ||= sources.length > 0;
    if (!classificationChanged && entry[field] === previous?.[field]) continue;
    for (const source of sources) {
      const ref = references.find((row) => isRecord(row) && row.id === source.id);
      if (!ref || ref.sourceType !== "government_or_regulatory") invalid(`${path}.${field}`, `Reference ${source.id} must identify a government or regulatory primary legal source.`);
    }
  }
  if (!hasSources) invalid(`${path}.notes`, "Cite a primary legal source with a [cite:reference-id] marker.");
  if ((classificationChanged || entry.notes !== previous?.notes) && /\b(refuter|research pass|worker output|proposal artifact|citation audit|source search)\b/i.test(entry.notes)) invalid(`${path}.notes`, "Keep research-process notes in private evidence; public notes must describe the law.");
}

export function blockingArticleIssues(issues: readonly ArticleChangeIssue[], publication = true, tolerateWarnings = false): ArticleChangeIssue[] {
  return issues.filter((issue) => issue.severity === "error" || (publication && !tolerateWarnings));
}

export function validateArticleChange(before: ArticleDocument, input: unknown, publication = true, restoring = false, options: ArticleChangeOptions = {}): ArticleDocument {
  const { article, issues } = checkArticleChange(before, input, publication, restoring, options);
  const blocking = blockingArticleIssues(issues, publication, options.tolerateWarnings);
  if (blocking.length > 0) throw invalidArticle(blocking);
  return article;
}
