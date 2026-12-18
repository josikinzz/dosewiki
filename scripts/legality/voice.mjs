export const READER_FIELDS = ["notes", "designation", "instrument", "status"];

const ALTERNATIVES = [
  String.raw`\b(fetched|inspected|reopened|re-?exported|tracker|packets?|dossier|orchestrator|refuter|subagent|worker|uncited|repaired|refuted|refutation)\b`,
  String.raw`\bstage\s[ab]\b`,
  String.raw`contentHash|data\.cloud|citationNeeded|canonicalStatus`,
  String.raw`\bcanonical\b(?!\s*/?\s*(connectivity\s*/?\s*)?SMILES)`,
  String.raw`\bnormali[sz]ed\sto\b`,
  String.raw`\b(legacy|existing|prior|previous|original|old|stale|supplied|live|uncited)\s(\w+\s)?(rows?|entry|entries|claim|status|wording|notes?|label|value|text|statement|conclusion|proposal|result|classification)\b`,
  String.raw`\bthis\s(row|dossier|draft|packet|research|audit|correction|repair)\b`,
  String.raw`\bthe\s(\w+\s)?result\sis\b`,
  String.raw`\bcontradicts\sthe\s(uncited|prior|previous|original|existing|legacy)\b`,
  String.raw`\b(is|was|are|were|remains?|substantively|directionally|materially)\s(supported|corrected|refuted|upheld|verified|unverified|confirmed|retained|correct|incorrect|reliable|right|wrong)\b`,
  String.raw`\bsupported\s(correction|repair|and\s\w+)\b`,
  String.raw`\bcorrected\s(to|from|rather|in\sprecision)\b`,
  String.raw`\bin\sprecision\b`,
  String.raw`\bshould\sbe\s(re-?)?(checked|reviewed|verified|confirmed|sourced)\b`,
  String.raw`\bneeds?\s(review|sourcing|verification)\b`,
  String.raw`\bbefore\spublication\b|\bmust\sbe\ssourced\b|\bcould\snot\sbe\sverified\b|\bcitation\sneeded\b|\bverified\sagainst\b`,
  String.raw`\bno\sclaim\sis\smade\b|\bnot\s(asserted|relied\son)\b|\bclaim\s(does|is|rests|tested)\b`,
  String.raw`\bsearch(es)?\s(run|returned|found|surfaced)\b|\bqueried\sfor\b|\bcheck\sof\b`,
  String.raw`\b(was|were)\s(not\s)?(checked|examined|reviewed|located|consulted|inspected|read|relied)\b`,
  String.raw`\bthe\s(cited|fetched|inspected|official|primary|first-party)\ssources?\b|\bthe\ssources?\s(nevertheless|directly|does|itself|identifies|supports|names|states)\b`,
  String.raw`\b(legal[\s-]regulated|restricted[\s-]other)\b`,
  String.raw`\b[a-z]+_[a-z]+(_[a-z]+)*\b`,
  // Source-document narration, defensive QA boilerplate & pipeline jargon
  String.raw`\b(eCFR|DailyMed|PDF|package\sleaflet|official\said|annex\said|non-authoritative|cached|scanned|consolidated\stext|official\sgazette\stext|final\s(?:Government\s)?draft|texto\svigente|text\svigente|republished|marked\stext|particip\.gov|web\.archive|wayback)\b`,
  String.raw`\b(does\snot\sestablish|does\snot\sdetermine|does\snot\simply|does\snot\sprove|not\sacross\sthe\sboard|applies\sonly\sto\sthe\sidentified|no\sseparate\sanalogue\sdetermination|do\snot\sappear\sby\sexact\sname|omits\sthe\sexact)\b`,
  String.raw`\b(reviewed\sagainst|research\sgaps?|mirror\streatment|independently\supheld|independently\sverified|divergent\sjurisdiction|primary-source|classification\sgaps?|settled\sfederal\sbaseline|source-backed)\b`,
];

const NOTES_ONLY_ALTERNATIVES = [
  // Printing/row mechanics belong at most in concise statute pinpoints (instrument), never in reader notes
  String.raw`\b(prints?|printed|row\s\d+|at\srow|point\s\d+|at\spoint|item\s\d+|at\sitem|line\s\d+|page\s\d+|entry\s\d+|listed\s\d+\smatching)\b`,
];

const INSTRUMENT_BLOAT_PATTERN = /\b(texto\svigente|text\svigente|última\sreforma|ultima\sreforma|current\seCFR|version\sdated|updated\s+\d+|as\sconsolidated\sthrough|as\samended\s(?:to|through|up\sto)|republished\sby|final\sdraft|approved\spackage\sleaflet|non-official\sconsolidated|in\sforce\sfrom|entered\sinto\sforce|dated\s\d{4}-\d{2}-\d{2})\b/i;

const ADVISORY_ALTERNATIVES = [
  String.raw`\bsupports\b`,
  String.raw`^\s*supported\b`,
  String.raw`\bthis\s(entry|result)\b`,
  String.raw`\bexamined\b`,
  String.raw`\bthe\sclaim\b`,
  String.raw`\banalog(ue)?[\s-]covered\b`,
];

const VOICE_PATTERN = new RegExp(ALTERNATIVES.join("|"), "i");
const VOICE_AUDIT_PATTERN = new RegExp([...ALTERNATIVES, ...ADVISORY_ALTERNATIVES].join("|"), "i");
const NOTES_VOICE_PATTERN = new RegExp([...ALTERNATIVES, ...NOTES_ONLY_ALTERNATIVES].join("|"), "i");
const NOTES_VOICE_AUDIT_PATTERN = new RegExp([...ALTERNATIVES, ...NOTES_ONLY_ALTERNATIVES, ...ADVISORY_ALTERNATIVES].join("|"), "i");

const STATUS_PATTERN = /\b[a-z]+_[a-z]+(_[a-z]+)*\b/i;

const CITE_MARKER = /\[cite:[^\]]+\]/g;

export const MAX_NOTE_SENTENCES = 3;
export const WARN_NOTE_CHARS = 320;
export const MAX_NOTE_CHARS = 360;
export const MAX_INSTRUMENT_CHARS = 140;
export const MAX_US_STATES_NOTE_SENTENCES = 2;
export const MAX_US_STATES_NOTE_CHARS = 220;

const LEGAL_ABBREVS = [
  "No", "Nos", "Art", "Arts", "Sec", "Secs", "s", "ss", "ch", "Ch", "par", "para", "paras",
  "pt", "Pt", "pts", "vol", "Vol", "cl", "Cl", "reg", "Reg", "regs", "Regs", "Cap", "cap",
  "Sch", "sch", "Div", "div", "Sub", "sub", "subsec", "Subsec", "subdiv", "Subdiv",
  "U\\.S\\.C", "C\\.F\\.R", "U\\.S", "D\\.C", "U\\.K", "E\\.U", "U\\.N", "N\\.S", "N\\.Y", "S\\.C",
  "St", "Dr", "Mr", "Mrs", "Ms", "Jr", "Sr", "vs", "v", "e\\.g", "i\\.e", "et al",
  "Jan", "Feb", "Mar", "Apr", "Aug", "Sep", "Sept", "Oct", "Nov", "Dec",
  "n\\.º", "nr", "Nr", "N\\.º", "n°", "Ord", "Decr", "S\\.I", "S\\.R", "P\\.L", "Pub",
  "K\\.D\\.P", "B\\.O\\.E", "D\\.O\\.F", "J\\.O", "G\\.U", "B\\.S", "M\\.O", "O\\.G", "S\\.G",
  "S\\.O", "C\\.R\\.C", "R\\.S\\.C", "S\\.C\\.C",
];

const LEGAL_ABBREV_REGEXES = LEGAL_ABBREVS.map((ab) => new RegExp(`\\b(${ab})\\.`, "gi"));

export function stripCitationMarkersForVoice(value) {
  if (typeof value !== "string") return "";
  return value.replace(CITE_MARKER, "").replace(/\s{2,}/g, " ").trim();
}

export function countReaderSentences(value) {
  let s = stripCitationMarkersForVoice(value);
  if (!s) return 0;
  s = s.replace(/(\d)\.(\d)/g, "$1<DOT>$2");
  s = s.replace(/§\.\s*(\d)/g, "§<DOT> $1");
  for (const re of LEGAL_ABBREV_REGEXES) {
    s = s.replace(re, "$1<DOT>");
  }
  // Single-letter statutory prefixes (e.g. "L. 5132", "R. 5132", "c. 19") before digits, excluding Roman numerals
  s = s.replace(/\b([A-HJ-UWYZ])\.(?=\s+\d)/gi, "$1<DOT>");
  s = s.replace(/(\d+)\.(?=\s+(§|Abs|jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec|january|february|march|april|june|july|august|september|october|november|december|de|du|des|der|die|das|del|della|le|la|les))/gi, "$1<DOT>");
  s = s.replace(/\.{3}/g, "<ELLIPSIS>");
  return s
    .replace(/[.!?]+["')\]]*$/, "")
    .split(/[.!?]+["')\]]*\s+(?=[A-Z0-9"'(])/)
    .map((part) => part.trim())
    .filter(Boolean).length;
}

export function instrumentBloatMatch(value) {
  if (typeof value !== "string" || value.length === 0) return null;
  return stripCitationMarkersForVoice(value).match(INSTRUMENT_BLOAT_PATTERN)?.[0] ?? null;
}

export function voiceMatch(field, value, mode = "block") {
  if (typeof value !== "string" || value.length === 0) return null;
  const text = value.replace(CITE_MARKER, "");
  if (field === "instrument") {
    const bloat = text.match(INSTRUMENT_BLOAT_PATTERN)?.[0];
    if (bloat) return bloat;
  }
  const pattern = field === "status"
    ? STATUS_PATTERN
    : field === "notes"
      ? (mode === "audit" ? NOTES_VOICE_AUDIT_PATTERN : NOTES_VOICE_PATTERN)
      : (mode === "audit" ? VOICE_AUDIT_PATTERN : VOICE_PATTERN);
  return text.match(pattern)?.[0] ?? null;
}

export function voiceHits(entry, mode = "block") {
  const hits = [];
  if (!entry || typeof entry !== "object") return hits;
  for (const field of READER_FIELDS) {
    const match = voiceMatch(field, entry[field], mode);
    if (match) hits.push({ field, match });
  }
  return hits;
}
