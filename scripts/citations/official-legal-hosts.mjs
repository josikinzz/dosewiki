const GOVERNMENT_TOP_LEVEL = new Set(["gov", "mil"]);
const GOVERNMENT_SECOND_LEVEL = new Set(["gov", "gob", "gouv", "go", "gv", "govt", "gc", "mil"]);
const OFFICIAL_HOST_SUFFIXES = Object.freeze([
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
  "officiele-overheidspublicaties.nl",
  "cbg-meb.nl",
  "irishstatutebook.ie",
  "hpra.ie",
  "gazzettaufficiale.it",
  "normattiva.it",
  "ansm.sante.fr",
  "boe.es",
  "aemps.es",
  "dre.pt",
  "diariodarepublica.pt",
  "infarmed.pt",
  "e-sbirka.cz",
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
  "pol.tr",
  "nic.in",
  "leg.br",
  "bcn.cl",
  "leychile.cl",
  "minsal.cl",
  "ispch.cl",
  "sahpra.org.za",
]);
const NON_LEGAL_GOVERNMENT_HOSTS = Object.freeze(["nih.gov", "clinicaltrials.gov"]);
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
  if (labels.length >= 3 && labels.at(-1).length === 2 && GOVERNMENT_SECOND_LEVEL.has(labels.at(-2))) return true;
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
