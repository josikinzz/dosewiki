import { normalizeDoi, normalizePmid } from "./referenceIdentity.mjs";

const USER_AGENT = "reference-identity-check/1.0";
const CSL_ACCEPT = "application/vnd.citationstyles.csl+json";
const ESUMMARY_URL = "https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esummary.fcgi";
const TITLE_MATCH_THRESHOLD = 0.8;
const NOT_FOUND_STATUSES = new Set([400, 404, 410]);
const DEFAULT_TIMEOUT_MS = 15_000;
const DEFAULT_MAX_ATTEMPTS = 5;
const DEFAULT_RETRY_DELAY_MS = 3_000;
const MAX_RETRY_DELAY_MS = 30_000;
const DEFAULT_BATCH_DELAY_MS = 2_000;

const STOPWORDS = new Set([
  "a", "an", "and", "are", "as", "at", "by", "for", "from", "in", "into", "is",
  "it", "its", "of", "on", "or", "the", "to", "via", "with",
]);

const GENERIC_SECTION_TITLES = new Set([
  "correspondence",
  "letter",
  "letter to the editor",
  "letters",
  "letters to the editor",
]);

const NOTICE_PREFIX_PATTERN = /^(?:erratum|(?:author |publisher )?correction|corrigendum|addendum|comment on|reply to|response to|(?:editorial )?expression of concern|notice of retraction|retraction|retracted)\b/u;

const STATUS_PRECEDENCE = ["malformed", "dead", "unverifiable", "mismatch"];
const PASSING_STATUSES = new Set(["verified", "no_identifier"]);

function toText(value) {
  return typeof value === "string" ? value.trim() : value == null ? "" : String(value).trim();
}

function textList(value) {
  const values = Array.isArray(value) ? value : [value];
  return values.map(toText).filter(Boolean);
}

function uniqueTexts(values) {
  const seen = new Set();
  const result = [];
  for (const value of values) {
    const text = toText(value);
    const key = text.toLowerCase();
    if (!text || seen.has(key)) continue;
    seen.add(key);
    result.push(text);
  }
  return result;
}

function titleTokens(value) {
  const text = toText(value)
    .replace(/<[^>]*>/g, " ")
    .normalize("NFKC")
    .toLowerCase()
    .normalize("NFKD")
    .replace(/\p{M}+/gu, "");
  const tokens = new Set();
  for (const chunk of text.split(/[\s/|\u2012-\u2015\u2E3A\u2E3B]+|-{2,}/u)) {
    const token = chunk.replace(/[^\p{L}\p{N}]+/gu, "");
    if (token && !STOPWORDS.has(token)) tokens.add(token);
  }
  return tokens;
}

function editDistance(left, right) {
  let previous = Array.from({ length: right.length + 1 }, (_value, index) => index);
  for (let row = 1; row <= left.length; row += 1) {
    const current = [row];
    for (let column = 1; column <= right.length; column += 1) {
      current[column] = Math.min(
        previous[column] + 1,
        current[column - 1] + 1,
        previous[column - 1] + (left[row - 1] === right[column - 1] ? 0 : 1),
      );
    }
    previous = current;
  }
  return previous[right.length];
}

function tokensMatch(left, right) {
  if (left === right) return true;
  const longest = Math.max(left.length, right.length);
  const allowedEdits = Math.floor(longest / 6);
  if (allowedEdits === 0 || Math.abs(left.length - right.length) > allowedEdits) return false;
  if (/\d/.test(left) || /\d/.test(right)) return false;
  return editDistance(left, right) <= allowedEdits;
}

export function titleTokenOverlap(left, right) {
  const leftTokens = titleTokens(left);
  const rightTokens = titleTokens(right);
  if (leftTokens.size === 0 || rightTokens.size === 0) return 0;
  const [smaller, larger] = leftTokens.size <= rightTokens.size
    ? [leftTokens, rightTokens]
    : [rightTokens, leftTokens];
  const largerTokens = [...larger];
  let shared = 0;
  for (const token of smaller) {
    if (larger.has(token) || largerTokens.some((candidate) => tokensMatch(token, candidate))) shared += 1;
  }
  return shared / smaller.size;
}

function noticePrefix(title) {
  const text = toText(title)
    .replace(/<[^>]*>/g, " ")
    .normalize("NFKC")
    .toLowerCase()
    .replace(/^[^\p{L}\p{N}]+/u, "")
    .replace(/\s+/g, " ");
  return text.match(NOTICE_PREFIX_PATTERN)?.[0] ?? "";
}

function sameWorkOverlap(left, right) {
  return noticePrefix(left) === noticePrefix(right) ? titleTokenOverlap(left, right) : 0;
}

function bestOverlap(leftValues, rightValues) {
  let best = 0;
  for (const left of leftValues) {
    for (const right of rightValues) best = Math.max(best, sameWorkOverlap(left, right));
  }
  return best;
}

function pmcIdFromUrl(value) {
  const text = toText(value);
  if (!text) return "";
  try {
    const parsed = new URL(text);
    const host = parsed.hostname.toLowerCase();
    if (host !== "pmc.ncbi.nlm.nih.gov" && host !== "www.ncbi.nlm.nih.gov" && host !== "ncbi.nlm.nih.gov") return "";
    const match = parsed.pathname.match(/\/PMC(\d+)(?:\/|$)/i);
    return match ? match[1] : "";
  } catch {
    return "";
  }
}

const DOI_ORG_URL_PATTERN = /^https?:\/\/(?:dx\.)?doi\.org\//i;
const PUBLISHER_DOI_PATH_PATTERN = /^\/doi\/(?:(?:abs|full|pdf|epdf|pdfdirect|epub|book|reader)\/)?(10\.\d{4,9}\/.+)$/i;
const PUBLISHER_DOI_VIEW_SUFFIX_PATTERN = /\/(?:abstract|full|pdf|epdf|summary|references|citedby|figures)$/i;

function decodeUrlText(value) {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

function doiFromUrl(value) {
  const text = toText(value);
  if (DOI_ORG_URL_PATTERN.test(text)) return normalizeDoi(decodeUrlText(text));
  try {
    const match = decodeUrlText(new URL(text).pathname).match(PUBLISHER_DOI_PATH_PATTERN);
    return match ? normalizeDoi(match[1].replace(PUBLISHER_DOI_VIEW_SUFFIX_PATTERN, "")) : "";
  } catch {
    return "";
  }
}

function malformedDoiUrl(value) {
  const text = toText(value);
  return DOI_ORG_URL_PATTERN.test(text) && !normalizeDoi(decodeUrlText(text)) ? text : "";
}

function pmidFromUrl(value) {
  const text = toText(value);
  if (!/^https?:\/\//i.test(text)) return "";
  return normalizePmid(text);
}

export function referenceIdentifiers(reference) {
  const fieldDoi = toText(reference?.doi);
  const rawPmid = toText(reference?.pmid);
  const urlDoi = doiFromUrl(reference?.url);
  const urlPmid = pmidFromUrl(reference?.url);
  return {
    rawDoi: fieldDoi || malformedDoiUrl(reference?.url),
    rawPmid,
    doi: fieldDoi ? normalizeDoi(fieldDoi) : urlDoi,
    pmid: rawPmid ? normalizePmid(rawPmid) : urlPmid,
    urlDoi,
    urlPmid,
    doiField: fieldDoi ? "doi" : "url",
  };
}

export function referenceCarriesIdentifier(reference) {
  const identifiers = referenceIdentifiers(reference);
  return Boolean(identifiers.rawDoi || identifiers.rawPmid || identifiers.doi || identifiers.pmid);
}

function finding(code, field, message) {
  return { code, field, message };
}

function defaultSleep(delayMs) {
  return new Promise((resolve) => setTimeout(resolve, delayMs));
}

function retryDelay(response, attempt, retryDelayMs) {
  const header = Number(response?.headers?.get?.("retry-after"));
  const delay = Number.isFinite(header) && header > 0 ? header * 1000 : retryDelayMs * 2 ** (attempt - 1);
  return Math.min(delay, MAX_RETRY_DELAY_MS);
}

async function fetchWithRetry(url, accept, options) {
  const fetchImpl = options.fetchImpl ?? globalThis.fetch;
  if (typeof fetchImpl !== "function") return { unavailable: "no fetch implementation is available" };
  const maxAttempts = Math.max(1, options.maxAttempts ?? DEFAULT_MAX_ATTEMPTS);
  const retryDelayMs = options.retryDelayMs ?? DEFAULT_RETRY_DELAY_MS;
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const sleepImpl = options.sleepImpl ?? defaultSleep;
  let lastProblem = "no response";

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    const controller = typeof AbortController === "function" ? new AbortController() : null;
    const timer = controller && timeoutMs > 0 ? setTimeout(() => controller.abort(), timeoutMs) : null;
    let response = null;
    try {
      response = await fetchImpl(url, {
        headers: { accept, "user-agent": USER_AGENT },
        redirect: "follow",
        ...(controller ? { signal: controller.signal } : {}),
      });
      if (response.status === 429 || response.status >= 500) {
        lastProblem = `HTTP ${response.status}`;
      } else {
        return { response, text: await response.text() };
      }
    } catch (error) {
      lastProblem = error instanceof Error ? error.message : String(error);
    } finally {
      if (timer) clearTimeout(timer);
    }
    if (attempt < maxAttempts) await sleepImpl(retryDelay(response, attempt, retryDelayMs));
  }
  return { unavailable: lastProblem };
}

function cslYear(record) {
  for (const key of ["issued", "published-print", "published-online", "created"]) {
    const year = Number(record?.[key]?.["date-parts"]?.[0]?.[0]);
    if (Number.isInteger(year) && year > 0) return year;
  }
  return null;
}

async function resolveDoi(doi, options) {
  const path = doi.split("/").map((part) => encodeURIComponent(part)).join("/");
  const { response, text, unavailable } = await fetchWithRetry(`https://doi.org/${path}`, CSL_ACCEPT, options);
  if (unavailable) return { state: "unavailable", message: `doi.org did not answer for ${doi}: ${unavailable}` };
  if (NOT_FOUND_STATUSES.has(response.status)) {
    return { state: "not_found", message: `doi.org returned HTTP ${response.status} for ${doi}` };
  }
  if (!response.ok) {
    return { state: "unavailable", message: `doi.org returned HTTP ${response.status} for ${doi}` };
  }
  const contentType = toText(response.headers?.get?.("content-type")).toLowerCase();
  if (!contentType.includes("json")) {
    return { state: "unavailable", message: `The registration agency for ${doi} returned no citation metadata` };
  }
  let record;
  try {
    record = JSON.parse(text);
  } catch {
    return { state: "unavailable", message: `doi.org returned unreadable metadata for ${doi}` };
  }
  const primary = textList(record?.title)[0] ?? "";
  const subtitle = textList(record?.subtitle)[0] ?? "";
  const titles = uniqueTexts([
    ...textList(record?.title),
    primary && subtitle ? `${primary}: ${subtitle}` : "",
    ...textList(record?.["original-title"]),
  ]);
  if (titles.length === 0) {
    return { state: "unavailable", message: `doi.org returned no title for ${doi}` };
  }
  return {
    state: "found",
    record: {
      title: titles[0],
      titles,
      containerTitle: textList(record?.["container-title"])[0] ?? null,
      year: cslYear(record),
    },
    bookTitles: [],
  };
}

function pubmedYear(record) {
  const match = toText(record?.pubdate || record?.sortpubdate).match(/\b(\d{4})\b/);
  return match ? Number(match[1]) : null;
}

function pubmedArticleId(record, idType) {
  const entry = (Array.isArray(record?.articleids) ? record.articleids : [])
    .find((candidate) => candidate?.idtype === idType);
  return toText(entry?.value);
}

async function resolvePmid(pmid, options) {
  const query = new URLSearchParams({ db: "pubmed", id: pmid, retmode: "json" });
  const { response, text, unavailable } = await fetchWithRetry(`${ESUMMARY_URL}?${query}`, "application/json", options);
  if (unavailable) return { state: "unavailable", message: `PubMed did not answer for PMID ${pmid}: ${unavailable}` };
  if (!response.ok) {
    return { state: "unavailable", message: `PubMed returned HTTP ${response.status} for PMID ${pmid}` };
  }
  let body;
  try {
    body = JSON.parse(text);
  } catch {
    return { state: "unavailable", message: `PubMed returned an unreadable summary for PMID ${pmid}` };
  }
  const record = body?.result?.[pmid];
  if (!record || typeof record !== "object") {
    return { state: "unavailable", message: `PubMed returned no summary for PMID ${pmid}` };
  }
  if (record.error) {
    return { state: "not_found", message: `PubMed has no record for PMID ${pmid} (${toText(record.error)})` };
  }
  const bookTitles = textList(record.booktitle);
  const primaryTitles = uniqueTexts([record.title, record.vernaculartitle]);
  const titles = uniqueTexts([...primaryTitles, ...bookTitles]);
  if (titles.length === 0) {
    return { state: "unavailable", message: `PubMed returned no title for PMID ${pmid}` };
  }
  const pubmedDoi = normalizeDoi(pubmedArticleId(record, "doi"));
  const pmcid = pubmedArticleId(record, "pmc").toUpperCase();
  return {
    state: "found",
    record: {
      title: titles[0],
      titles,
      containerTitle: toText(record.fulljournalname) || toText(record.source) || bookTitles[0] || null,
      year: pubmedYear(record),
      doi: pubmedDoi || null,
      pmcid: pmcid || null,
    },
    primaryTitles,
    bookTitles,
  };
}

function storedTitleMatches(reference, resolution) {
  const storedTitle = toText(reference?.title);
  const storedContainer = toText(reference?.containerTitle);
  const primaryTitles = resolution.primaryTitles ?? resolution.record.titles;
  if (storedTitle && bestOverlap([storedTitle], [...primaryTitles, ...resolution.bookTitles]) >= TITLE_MATCH_THRESHOLD) {
    return true;
  }
  return Boolean(storedContainer) && bestOverlap([storedContainer], primaryTitles) >= TITLE_MATCH_THRESHOLD;
}

function isGenericSectionTitle(title) {
  return GENERIC_SECTION_TITLES.has(toText(title).toLowerCase().replace(/[^a-z]+/g, " ").trim());
}

function sameTitleTokens(left, right) {
  const leftTokens = titleTokens(left);
  const rightTokens = titleTokens(right);
  if (leftTokens.size === 0 || leftTokens.size !== rightTokens.size) return false;
  for (const token of leftTokens) {
    if (!rightTokens.has(token)) return false;
  }
  return noticePrefix(left) === noticePrefix(right);
}

function identifiersAgree(doi, doiResolution, pmidResolution) {
  const pubmedDoi = pmidResolution.record.doi;
  if (pubmedDoi && pubmedDoi === doi) return true;
  if (pubmedDoi) {
    return doiResolution.record.titles.some((left) => (
      pmidResolution.record.titles.some((right) => sameTitleTokens(left, right))
    ));
  }
  if (bestOverlap(doiResolution.record.titles, pmidResolution.record.titles) >= TITLE_MATCH_THRESHOLD) return true;
  const sameContainer = titleTokenOverlap(
    doiResolution.record.containerTitle,
    pmidResolution.record.containerTitle,
  ) >= TITLE_MATCH_THRESHOLD;
  const doiYear = doiResolution.record.year;
  const pmidYear = pmidResolution.record.year;
  const sameYear = Boolean(doiYear && pmidYear) && Math.abs(doiYear - pmidYear) <= 1;
  return isGenericSectionTitle(doiResolution.record.title) && sameContainer && sameYear;
}

function quoted(value) {
  return `"${toText(value)}"`;
}

function statusFor(findings) {
  const codes = new Set(findings.map((entry) => entry.code));
  const statusByCode = {
    doi_malformed: "malformed",
    pmid_malformed: "malformed",
    pmid_is_pmc_number: "malformed",
    doi_not_found: "dead",
    pmid_not_found: "dead",
    resolver_unavailable: "unverifiable",
    doi_title_mismatch: "mismatch",
    pmid_title_mismatch: "mismatch",
    doi_pmid_disagree: "mismatch",
    doi_url_conflict: "mismatch",
    pmid_url_conflict: "mismatch",
  };
  const statuses = new Set([...codes].map((code) => statusByCode[code]).filter(Boolean));
  return STATUS_PRECEDENCE.find((status) => statuses.has(status)) ?? "verified";
}

export async function verifyReferenceIdentity(reference, options = {}) {
  const resolved = { doi: null, pmid: null };
  try {
    const { rawDoi, rawPmid, doi, pmid, urlDoi, urlPmid, doiField } = referenceIdentifiers(reference);
    if (!rawDoi && !rawPmid && !doi && !pmid) {
      return { status: "no_identifier", findings: [], resolved };
    }

    const findings = [];
    if (rawDoi && !doi) {
      findings.push(finding("doi_malformed", doiField, `${quoted(rawDoi)} is not a DOI of the form 10.<registrant>/<suffix>`));
    }
    if (rawPmid && !pmid) {
      findings.push(finding("pmid_malformed", "pmid", `${quoted(rawPmid)} is not a PubMed identifier`));
    }
    if (doiField === "doi" && doi && urlDoi && urlDoi !== doi) {
      findings.push(finding("doi_url_conflict", "url", `The reference URL names DOI ${urlDoi} but the doi field holds ${doi}`));
    }
    if (rawPmid && pmid && urlPmid && urlPmid !== pmid) {
      findings.push(finding("pmid_url_conflict", "url", `The reference URL names PMID ${urlPmid} but the pmid field holds ${pmid}`));
    }

    const doiResolution = doi ? await resolveDoi(doi, options) : null;
    const pmidResolution = pmid ? await resolvePmid(pmid, options) : null;
    if (doiResolution?.state === "found") resolved.doi = doiResolution.record;
    if (pmidResolution?.state === "found") resolved.pmid = pmidResolution.record;

    for (const [field, resolution, code] of [
      ["doi", doiResolution, "doi_not_found"],
      ["pmid", pmidResolution, "pmid_not_found"],
    ]) {
      if (resolution?.state === "not_found") findings.push(finding(code, field, resolution.message));
      if (resolution?.state === "unavailable") findings.push(finding("resolver_unavailable", field, resolution.message));
    }

    const urlPmc = pmcIdFromUrl(reference?.url);
    if (pmid && urlPmc && pmid === urlPmc && pmidResolution && pmidResolution.state !== "unavailable") {
      const recordPmc = pmidResolution.record?.pmcid ?? null;
      if (recordPmc !== `PMC${urlPmc}`) {
        findings.push(finding(
          "pmid_is_pmc_number",
          "pmid",
          `PMID ${pmid} repeats the PMC${urlPmc} number in the reference URL; PubMed lists ${recordPmc ?? "no PMC id"} for PMID ${pmid}`,
        ));
      }
    }

    const found = [
      ["doi", doiResolution],
      ["pmid", pmidResolution],
    ].filter(([, resolution]) => resolution?.state === "found");
    const blocked = findings.some((entry) => ["malformed", "dead", "unverifiable"].includes(statusFor([entry])));
    if (!blocked && found.length > 0) {
      const matches = Object.fromEntries(found.map(([field, resolution]) => [field, storedTitleMatches(reference, resolution)]));
      const titleRulePasses = Object.values(matches).some(Boolean);
      const agree = doiResolution?.state === "found" && pmidResolution?.state === "found"
        ? identifiersAgree(doi, doiResolution, pmidResolution)
        : true;
      if (!titleRulePasses || !agree) {
        for (const [field, resolution] of found) {
          if (matches[field]) continue;
          findings.push(finding(
            `${field}_title_mismatch`,
            field,
            `Stored title ${quoted(reference?.title)} does not match the ${field === "doi" ? "DOI" : "PubMed"} record ${quoted(resolution.record.title)}`,
          ));
        }
      }
      if (!agree) {
        findings.push(finding(
          "doi_pmid_disagree",
          matches.doi && !matches.pmid ? "pmid" : "doi",
          `DOI ${doi} names ${quoted(doiResolution.record.title)} but PMID ${pmid} names ${quoted(pmidResolution.record.title)}${pmidResolution.record.doi ? ` with DOI ${pmidResolution.record.doi}` : ""}`,
        ));
      }
    }

    return { status: statusFor(findings), findings, resolved };
  } catch (error) {
    return {
      status: "unverifiable",
      findings: [finding(
        "resolver_unavailable",
        "doi",
        `Identity check failed: ${error instanceof Error ? error.message : String(error)}`,
      )],
      resolved,
    };
  }
}

export async function verifyReferenceIdentities(references, options = {}) {
  const sleepImpl = options.sleepImpl ?? defaultSleep;
  const delayMs = options.batchDelayMs ?? DEFAULT_BATCH_DELAY_MS;
  const results = [];
  for (const [index, reference] of (references ?? []).entries()) {
    if (index > 0 && delayMs > 0) await sleepImpl(delayMs);
    results.push({ reference, result: await verifyReferenceIdentity(reference, options) });
  }
  return results;
}

function resolvedTitleSummary(result) {
  const parts = [];
  if (result?.resolved?.doi?.title) parts.push(`DOI record ${quoted(result.resolved.doi.title)}`);
  if (result?.resolved?.pmid?.title) parts.push(`PubMed record ${quoted(result.resolved.pmid.title)}`);
  return parts.length > 0 ? parts.join("; ") : "no resolver returned a title";
}

export function assertReferenceIdentityVerified(reference, result) {
  if (PASSING_STATUSES.has(result?.status)) return;
  const id = toText(reference?.id) || toText(reference?.title) || "(no id)";
  const findings = Array.isArray(result?.findings) && result.findings.length > 0
    ? result.findings.map((entry) => `${entry.code} on ${entry.field}: ${entry.message}`).join("; ")
    : "no findings were recorded";
  throw new Error(
    `Reference ${id} failed the identity gate (${result?.status ?? "no result"}): ${findings}. Resolved title: ${resolvedTitleSummary(result)}.`,
  );
}

export function referenceIdentityProvenance(result) {
  if (result?.status !== "verified") return [];
  const entries = [];
  if (result.resolved?.doi) {
    entries.push({ kind: "fetched", source: "reference-identity-gate", provider: "doi.org", fields: ["doi"] });
  }
  if (result.resolved?.pmid) {
    entries.push({ kind: "fetched", source: "reference-identity-gate", provider: "pubmed-esummary", fields: ["pmid"] });
  }
  return entries;
}
