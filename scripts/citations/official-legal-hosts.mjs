const GOVERNMENT_TOP_LEVEL = new Set(["gov", "mil"]);
const RESERVED_GOVERNMENT_SUFFIXES = Object.freeze([
  "gov.uk",
  "gov.au",
  "gc.ca",
  "gouv.qc.ca",
  "govt.nz",
  "gob.mx",
  "gouv.fr",
  "go.jp",
  "gv.at",
  "gov.br",
  "gob.es",
  "gob.ar",
  "go.kr",
  "gov.sg",
  "gov.ie",
  "gov.za",
  "gov.in",
  "gov.pl",
  "gov.pt",
  "gov.it",
  "gov.il",
  "gov.hk",
  "gov.tw",
  "gov.my",
  "gov.ph",
  "gov.ua",
  "gov.tr",
  "gov.gr",
  "gov.hu",
  "gov.sk",
  "gov.si",
  "gov.hr",
  "gov.ro",
  "gov.bg",
  "gov.lv",
  "gov.lt",
  "gov.ee",
  "gov.cz",
  "gov.mt",
  "gov.cy",
  "gov.cn",
  "gov.kh",
  "go.th",
  "go.id",
  "go.cr",
  "gob.cl",
  "gob.pe",
  "gov.co",
  "gob.ec",
  "gob.uy",
  "gob.py",
  "gob.bo",
  "gob.ve",
  "gob.pa",
  "gob.do",
  "gob.gt",
  "gob.hn",
  "gob.sv",
  "gob.ni",
  "gov.ng",
  "gov.ke",
  "gov.eg",
  "gov.ma",
  "gov.ae",
  "gov.sa",
  "gov.qa",
  "gov.om",
  "gov.bh",
  "gov.kw",
  "gov.jo",
  "gov.lb",
  "gov.pk",
  "gov.bd",
  "gov.lk",
  "gov.np",
  "gov.vn",
  "gov.ru",
  "gov.by",
  "gov.kz",
  "gov.ge",
  "gov.am",
  "gov.az",
  "gouv.be",
  "gouv.lu",
  "gouv.mc",
  "gov.im",
  "gov.je",
  "gov.gg",
  "gov.gi",
  "gov.bm",
  "gov.ky",
  "gov.pr",
  "gov.vi",
  "gov.gu",
]);
const OFFICIAL_HOST_SUFFIXES = Object.freeze([
  ...RESERVED_GOVERNMENT_SUFFIXES,
  "admin.ch",
  "bger.ch",
  "swissmedic.ch",
  "canada.ca",
  "europa.eu",
  "public.lu",
  "u.ae",
  "fgov.be",
  "belgium.be",
  "afmps.be",
  "fagg.be",
  "famhp.be",
  "fagg-afmps.be",
  "afmps-fagg.be",
  "bund.de",
  "bgbl.de",
  "bundesanzeiger.de",
  "gesetze-im-internet.de",
  "bfarm.de",
  "overheid.nl",
  "rijksoverheid.nl",
  "government.nl",
  "officielebekendmakingen.nl",
  "cbg-meb.nl",
  "irishstatutebook.ie",
  "hpra.ie",
  "gazzettaufficiale.it",
  "normattiva.it",
  "ansm.sante.fr",
  "boe.es",
  "dre.pt",
  "diariodarepublica.pt",
  "infarmed.pt",
  "e-sbirka.cz",
  "mvcr.cz",
  "nsoud.cz",
  "usoud.cz",
  "sukl.cz",
  "slov-lex.sk",
  "pisrs.si",
  "uradni-list.si",
  "nn.hr",
  "just.ro",
  "anm.ro",
  "parliament.bg",
  "government.bg",
  "et.gr",
  "eof.gr",
  "legislation.mt",
  "likumi.lv",
  "riigiteataja.ee",
  "ravimiamet.ee",
  "lrs.lt",
  "finlex.fi",
  "valtioneuvosto.fi",
  "stm.fi",
  "fimea.fi",
  "retsinformation.dk",
  "lovtidende.dk",
  "laegemiddelstyrelsen.dk",
  "regjeringen.no",
  "dmp.no",
  "riksdagen.se",
  "regeringen.se",
  "svenskforfattningssamling.se",
  "lakemedelsverket.se",
  "folkhalsomyndigheten.se",
  "ehalsomyndigheten.se",
  "government.ru",
  "kremlin.ru",
  "vsrf.ru",
  "pol.tr",
  "nic.in",
  "leg.br",
  "bcn.cl",
  "leychile.cl",
  "minsal.cl",
  "ispch.cl",
  "sahpra.org.za",
]);
const NON_LEGAL_GOVERNMENT_HOSTS = Object.freeze([
  "nih.gov",
  "clinicaltrials.gov",
  "webbook.nist.gov",
  "osti.gov",
  "medlineplus.gov",
  "drugabuse.gov",
  "cdc.gov",
  "emcdda.europa.eu",
]);
const ARCHIVE_CAPTURE_PATTERN = /^https?:\/\/(?:web\.)?archive\.org\/web\/[0-9a-z_*]+\/(https?:\/\/.+)$/i;

function hostOf(value) {
  if (typeof value !== "string") return "";
  try {
    const parsed = new URL(value.trim());
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return "";
    return parsed.hostname.toLowerCase().replace(/\.$/, "");
  } catch {
    return "";
  }
}

function onSuffix(host, suffix) {
  return host === suffix || host.endsWith(`.${suffix}`);
}

export function archivedTargetUrl(value) {
  if (typeof value !== "string") return null;
  const match = value.trim().match(ARCHIVE_CAPTURE_PATTERN);
  return match ? match[1] : null;
}

export function isOfficialLegalHost(host) {
  if (!host || NON_LEGAL_GOVERNMENT_HOSTS.some((suffix) => onSuffix(host, suffix))) return false;
  const labels = host.split(".");
  if (labels.length >= 2 && GOVERNMENT_TOP_LEVEL.has(labels.at(-1))) return true;
  return OFFICIAL_HOST_SUFFIXES.some((suffix) => onSuffix(host, suffix));
}

export function officialLegalLinkHost(reference) {
  const link = typeof reference?.url === "string" && reference.url.trim()
    ? reference.url
    : reference?.archiveUrl;
  const target = archivedTargetUrl(link) ?? link;
  const host = hostOf(target);
  return { host: host || null, official: isOfficialLegalHost(host) };
}
