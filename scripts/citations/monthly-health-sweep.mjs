#!/usr/bin/env bun
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { basename, join, resolve } from "node:path";
import { isIP } from "node:net";
import { fileURLToPath } from "node:url";

import { officialLegalLinkHost } from "./official-legal-hosts.mjs";

const PUBLIC_API_BASE = "https://dose.wiki";
const USER_AGENT = "citation-health-sweep/1.0";
const MIN_HOST_INTERVAL_MS = 334;
const URL_CHECK_CONCURRENCY = 4;
const REQUEST_TIMEOUT_MS = 15000;
const DEFAULT_URL_LIMIT = 2000;
const LEGAL_SOURCE_TYPE = "government_or_regulatory";
const LEGACY_FIELDS = Object.freeze(["citations", "source_citations"]);
const MARKER_SKIPPED_ROOTS = new Set(["references", "editorial_review", "section_gaps", ...LEGACY_FIELDS]);
const CITE_TOKEN_PATTERN = /\[cite:([A-Za-z0-9][A-Za-z0-9._:-]*)\]/g;
const SELF_HOSTS = Object.freeze(["dose.wiki"]);
const TUNNEL_HOSTS = Object.freeze([
  "trycloudflare.com",
  "ngrok.io",
  "ngrok.app",
  "ngrok-free.app",
  "ngrok-free.dev",
  "loca.lt",
  "localtunnel.me",
  "serveo.net",
  "localhost.run",
  "lhr.life",
  "pinggy.io",
  "pinggy.link",
  "ts.net",
  "devtunnels.ms",
]);
const PRIVATE_SUFFIXES = Object.freeze(["localhost", "local", "internal", "lan", "home", "home.arpa", "corp", "intranet"]);
const BROKEN_STATUSES = new Set([404, 410]);
const BROKEN_NETWORK_CODES = new Set(["ENOTFOUND", "EAI_AGAIN", "ECONNREFUSED", "ERR_TLS_CERT_ALTNAME_INVALID", "CERT_HAS_EXPIRED"]);
const HEAD_FALLBACK_STATUSES = new Set([400, 403, 405, 406, 429, 500, 501, 502, 503]);

const USAGE = `Usage: bun run citations:monthly-sweep -- (--articles-dir <dir> | --public-api) [options]

Read-only citation and legality health sweep. Writes nothing to any database.

  --articles-dir <dir>  Read article JSON files (exports or /api/v1/substances/<slug> records).
  --public-api          Read every substance from ${PUBLIC_API_BASE}/api/v1/substances (at most 3 requests per second).
  --slug <slug>         Check only this slug (repeatable).
  --limit <n>           Check at most n articles.
  --check-urls          Also probe reference and legacy citation links for rot (at most 3 requests per second per host).
  --url-limit <n>       Probe at most n distinct links (default ${DEFAULT_URL_LIMIT}).
  --out <path>          Write the JSON report to a file instead of stdout.
  --fail-on-issues      Exit 1 when any issue is found.
`;

function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function parseArgs(argv) {
  const options = { slugs: [], limit: null, urlLimit: DEFAULT_URL_LIMIT, checkUrls: false, failOnIssues: false, out: null };
  const takeValue = (index, flag) => {
    const value = argv[index + 1];
    if (value === undefined || value.startsWith("--")) throw new Error(`${flag} needs a value.`);
    return value;
  };
  const positiveInteger = (value, flag) => {
    const parsed = Number(value);
    if (!Number.isInteger(parsed) || parsed < 1) throw new Error(`${flag} must be a positive integer.`);
    return parsed;
  };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === "--") continue;
    if (arg === "--help" || arg === "-h") options.help = true;
    else if (arg === "--articles-dir") options.articlesDir = takeValue(index++, arg);
    else if (arg === "--public-api") options.publicApi = true;
    else if (arg === "--slug") options.slugs.push(takeValue(index++, arg));
    else if (arg === "--limit") options.limit = positiveInteger(takeValue(index++, arg), arg);
    else if (arg === "--url-limit") options.urlLimit = positiveInteger(takeValue(index++, arg), arg);
    else if (arg === "--check-urls") options.checkUrls = true;
    else if (arg === "--fail-on-issues") options.failOnIssues = true;
    else if (arg === "--out") options.out = takeValue(index++, arg);
    else throw new Error(`Unknown argument: ${arg}`);
  }
  if (!options.help && Boolean(options.articlesDir) === Boolean(options.publicApi)) {
    throw new Error("Pass exactly one of --articles-dir <dir> or --public-api.");
  }
  return options;
}

function unwrapArticle(parsed) {
  if (isRecord(parsed) && isRecord(parsed.data) && isRecord(parsed.meta)) return parsed.data;
  if (isRecord(parsed) && isRecord(parsed.article)) return parsed.article;
  return parsed;
}

function readArticlesDir(dir) {
  const root = resolve(dir);
  const articles = [];
  const readErrors = [];
  const files = readdirSync(root).filter((name) => name.endsWith(".json")).sort();
  for (const name of files) {
    try {
      const parsed = JSON.parse(readFileSync(join(root, name), "utf8"));
      const entries = Array.isArray(parsed) ? parsed.map(unwrapArticle) : [unwrapArticle(parsed)];
      for (const article of entries) {
        if (!isRecord(article)) throw new Error("not an article record");
        articles.push({ slug: typeof article.slug === "string" ? article.slug : basename(name, ".json"), article });
      }
    } catch (error) {
      readErrors.push({ source: name, error: error instanceof Error ? error.message : String(error) });
    }
  }
  return { articles, readErrors };
}

function createHostThrottle() {
  const nextSlot = new Map();
  return async function waitForHost(host) {
    const now = Date.now();
    const slot = Math.max(now, nextSlot.get(host) ?? 0);
    nextSlot.set(host, slot + MIN_HOST_INTERVAL_MS);
    if (slot > now) await new Promise((done) => setTimeout(done, slot - now));
  };
}

async function readJson(url, waitForHost) {
  await waitForHost(new URL(url).hostname);
  const response = await fetch(url, {
    headers: { "User-Agent": USER_AGENT, Accept: "application/json" },
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.json();
}

async function readPublicApi(options, waitForHost) {
  const readErrors = [];
  let slugs = options.slugs;
  if (slugs.length === 0) {
    slugs = [];
    let cursor = null;
    do {
      const listUrl = new URL("/api/v1/substances", PUBLIC_API_BASE);
      listUrl.searchParams.set("limit", "100");
      if (cursor) listUrl.searchParams.set("cursor", cursor);
      const page = await readJson(listUrl.toString(), waitForHost);
      if (!Array.isArray(page?.data)) throw new Error("The substance list response has no data array.");
      for (const entry of page.data) if (typeof entry?.slug === "string") slugs.push(entry.slug);
      cursor = page.pagination?.has_more ? page.pagination.next_cursor : null;
    } while (cursor && (options.limit === null || slugs.length < options.limit));
  }
  if (options.limit !== null) slugs = slugs.slice(0, options.limit);
  const articles = [];
  for (const slug of slugs) {
    try {
      const record = await readJson(new URL(`/api/v1/substances/${encodeURIComponent(slug)}`, PUBLIC_API_BASE).toString(), waitForHost);
      const article = unwrapArticle(record);
      if (!isRecord(article)) throw new Error("not an article record");
      articles.push({ slug, article });
    } catch (error) {
      readErrors.push({ source: slug, error: error instanceof Error ? error.message : String(error) });
    }
  }
  return { articles, readErrors };
}

function walkStrings(value, path, visit) {
  if (typeof value === "string") {
    visit(value, path);
    return;
  }
  if (Array.isArray(value)) {
    value.forEach((entry, index) => walkStrings(entry, `${path}[${index}]`, visit));
    return;
  }
  if (!isRecord(value)) return;
  for (const [key, child] of Object.entries(value)) {
    if (!path && MARKER_SKIPPED_ROOTS.has(key)) continue;
    walkStrings(child, path ? `${path}.${key}` : key, visit);
  }
}

function citedIds(text) {
  return Array.from(text.matchAll(CITE_TOKEN_PATTERN), (match) => match[1]);
}

function hostOf(value) {
  try {
    const parsed = new URL(value.trim());
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return null;
    return parsed.hostname.toLowerCase().replace(/^\[|\]$/g, "").replace(/\.$/, "");
  } catch {
    return null;
  }
}

function onSuffix(host, suffix) {
  return host === suffix || host.endsWith(`.${suffix}`);
}

function isPrivateAddress(host) {
  const version = isIP(host);
  if (version === 4) {
    const [a, b] = host.split(".").map(Number);
    return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31)
      || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127);
  }
  if (version === 6) return host === "::1" || /^f[cd]/i.test(host) || /^fe[89ab]/i.test(host) || host.startsWith("::ffff:");
  return !host.includes(".") || PRIVATE_SUFFIXES.some((suffix) => onSuffix(host, suffix));
}

export function classifyLegacyUrl(url) {
  if (typeof url !== "string" || !url.trim()) return "plain_text";
  const host = hostOf(url);
  if (!host) return "plain_text";
  if (SELF_HOSTS.some((suffix) => onSuffix(host, suffix))) return "self_citing";
  if (TUNNEL_HOSTS.some((suffix) => onSuffix(host, suffix))) return "tunnel";
  if (isPrivateAddress(host)) return "private";
  return null;
}

export function sweepArticle(article) {
  const issues = [];
  const references = Array.isArray(article.references) ? article.references.filter(isRecord) : [];
  const byId = new Map();
  const counts = new Map();
  for (const reference of references) {
    if (typeof reference.id !== "string") continue;
    counts.set(reference.id, (counts.get(reference.id) ?? 0) + 1);
    if (!byId.has(reference.id)) byId.set(reference.id, reference);
  }
  for (const [id, count] of counts) {
    if (count > 1) issues.push({ code: "duplicate_reference_id", referenceId: id, count });
  }

  walkStrings(article, "", (text, fieldPath) => {
    for (const id of citedIds(text)) {
      if (!byId.has(id)) issues.push({ code: "dangling_cite_marker", referenceId: id, fieldPath });
    }
  });
  const visitReferenceIds = (value, path) => {
    if (Array.isArray(value)) {
      value.forEach((entry, index) => visitReferenceIds(entry, `${path}[${index}]`));
      return;
    }
    if (!isRecord(value)) return;
    for (const [key, child] of Object.entries(value)) {
      if (!path && MARKER_SKIPPED_ROOTS.has(key)) continue;
      const childPath = path ? `${path}.${key}` : key;
      if (key === "reference_ids" && Array.isArray(child)) {
        for (const id of child) {
          if (typeof id === "string" && !byId.has(id)) issues.push({ code: "dangling_reference_id", referenceId: id, fieldPath: childPath });
        }
      } else {
        visitReferenceIds(child, childPath);
      }
    }
  };
  visitReferenceIds(article, "");

  const countries = isRecord(article.legality?.countries) ? article.legality.countries : {};
  const legalityFlags = new Map();
  for (const [country, entry] of Object.entries(countries)) {
    walkStrings(entry, `legality.countries.${country}`, (text, fieldPath) => {
      for (const id of citedIds(text)) {
        const reference = byId.get(id);
        if (!reference) continue;
        const { host, official } = officialLegalLinkHost(reference);
        if (!official) legalityFlags.set(`host:${id}:${country}`, { code: "legality_non_official_host", referenceId: id, country, fieldPath, host });
        if (reference.sourceType !== LEGAL_SOURCE_TYPE) {
          legalityFlags.set(`type:${id}:${country}`, {
            code: "legality_source_type",
            referenceId: id,
            country,
            fieldPath,
            sourceType: reference.sourceType ?? null,
          });
        }
      }
    });
  }
  issues.push(...legalityFlags.values());

  for (const field of LEGACY_FIELDS) {
    const entries = Array.isArray(article[field]) ? article[field] : [];
    entries.forEach((entry, index) => {
      const url = isRecord(entry) ? entry.url : entry;
      const kind = classifyLegacyUrl(url);
      if (kind) issues.push({ code: `legacy_${kind}_url`, fieldPath: `${field}[${index}]`, url: typeof url === "string" ? url : null });
    });
  }
  return issues;
}

function collectLinks(article) {
  const links = [];
  for (const reference of Array.isArray(article.references) ? article.references : []) {
    if (isRecord(reference) && typeof reference.url === "string") links.push({ url: reference.url, referenceId: reference.id ?? null });
  }
  for (const field of LEGACY_FIELDS) {
    (Array.isArray(article[field]) ? article[field] : []).forEach((entry, index) => {
      if (isRecord(entry) && typeof entry.url === "string") links.push({ url: entry.url, fieldPath: `${field}[${index}]` });
    });
  }
  return links.filter(({ url }) => !classifyLegacyUrl(url));
}

function errorCode(error) {
  return error?.cause?.code ?? error?.code ?? error?.name ?? "error";
}

async function probeLink(url, waitForHost) {
  const host = hostOf(url);
  const headers = { "User-Agent": USER_AGENT };
  try {
    await waitForHost(host);
    const head = await fetch(url, { method: "HEAD", redirect: "follow", headers, signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
    if (!HEAD_FALLBACK_STATUSES.has(head.status)) return { status: head.status };
  } catch (error) {
    if (BROKEN_NETWORK_CODES.has(errorCode(error))) return { status: null, error: errorCode(error) };
  }
  try {
    await waitForHost(host);
    const get = await fetch(url, { method: "GET", redirect: "follow", headers, signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
    await get.body?.cancel();
    return { status: get.status };
  } catch (error) {
    return { status: null, error: errorCode(error) };
  }
}

async function checkUrls(results, urlLimit, waitForHost) {
  const owners = new Map();
  for (const { slug, links } of results) {
    for (const link of links) {
      if (!owners.has(link.url)) owners.set(link.url, []);
      owners.get(link.url).push({ slug, ...(link.referenceId ? { referenceId: link.referenceId } : { fieldPath: link.fieldPath }) });
    }
  }
  const urls = [...owners.keys()].slice(0, urlLimit);
  const outcomes = new Map();
  let cursor = 0;
  async function worker() {
    while (cursor < urls.length) {
      const url = urls[cursor++];
      outcomes.set(url, await probeLink(url, waitForHost));
    }
  }
  await Promise.all(Array.from({ length: Math.min(URL_CHECK_CONCURRENCY, urls.length) }, worker));
  const broken = [];
  const uncertain = [];
  for (const url of urls) {
    const outcome = outcomes.get(url);
    const row = { url, ...outcome, citedBy: owners.get(url) };
    if (BROKEN_STATUSES.has(outcome.status) || BROKEN_NETWORK_CODES.has(outcome.error)) broken.push(row);
    else if (outcome.status === null || outcome.status >= 400) uncertain.push(row);
  }
  return { distinctLinks: owners.size, checked: urls.length, skipped: owners.size - urls.length, broken, uncertain };
}

export async function runSweep(options) {
  const waitForHost = createHostThrottle();
  const { articles: loaded, readErrors } = options.publicApi
    ? await readPublicApi(options, waitForHost)
    : readArticlesDir(options.articlesDir);
  let articles = options.slugs.length > 0 && !options.publicApi
    ? loaded.filter(({ slug }) => options.slugs.includes(slug))
    : loaded;
  if (options.limit !== null) articles = articles.slice(0, options.limit);

  const results = articles.map(({ slug, article }) => ({ slug, issues: sweepArticle(article), links: collectLinks(article) }));
  const totals = {};
  for (const { issues } of results) for (const { code } of issues) totals[code] = (totals[code] ?? 0) + 1;
  const report = {
    generatedAt: new Date().toISOString(),
    source: options.publicApi ? { kind: "public-api", base: PUBLIC_API_BASE } : { kind: "articles-dir" },
    articlesChecked: results.length,
    articlesWithIssues: results.filter(({ issues }) => issues.length > 0).length,
    issueCount: results.reduce((sum, { issues }) => sum + issues.length, 0),
    totals,
    readErrors,
    articles: results.filter(({ issues }) => issues.length > 0).map(({ slug, issues }) => ({ slug, issues })),
  };
  if (options.checkUrls) {
    report.urlChecks = await checkUrls(results, options.urlLimit, waitForHost);
    report.issueCount += report.urlChecks.broken.length;
    if (report.urlChecks.broken.length > 0) report.totals.broken_link = report.urlChecks.broken.length;
  }
  return report;
}

export async function main(argv = process.argv.slice(2)) {
  let options;
  try {
    options = parseArgs(argv);
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    console.error(USAGE);
    return 2;
  }
  if (options.help) {
    console.log(USAGE);
    return 0;
  }
  const report = await runSweep(options);
  const json = `${JSON.stringify(report, null, 2)}\n`;
  if (options.out) writeFileSync(resolve(options.out), json);
  else process.stdout.write(json);
  console.error(
    `Checked ${report.articlesChecked} articles: ${report.issueCount} issues in ${report.articlesWithIssues} articles, ${report.readErrors.length} read errors.`,
  );
  if (report.readErrors.length > 0) return 2;
  return options.failOnIssues && report.issueCount > 0 ? 1 : 0;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().then(
    (code) => {
      process.exitCode = code;
    },
    (error) => {
      console.error(error instanceof Error ? error.stack ?? error.message : String(error));
      process.exitCode = 2;
    },
  );
}
