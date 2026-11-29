const MONTHS = [
  ["January", "Jan"], ["February", "Feb"], ["March", "Mar"], ["April", "Apr"], ["May"], ["June", "Jun"],
  ["July", "Jul"], ["August", "Aug"], ["September", "Sept", "Sep"], ["October", "Oct"], ["November", "Nov"], ["December", "Dec"],
];
const FOREIGN_MONTHS = [
  ["janvier", "januar", "enero", "gennaio", "janeiro", "januari", "styczeń", "stycznia", "leden", "ledna", "ocak", "tammikuuta", "января", "січня", "януари"],
  ["février", "fevrier", "februar", "febrero", "febbraio", "fevereiro", "februari", "lutego", "únor", "února", "şubat", "helmikuuta", "февраля", "лютого", "февруари"],
  ["mars", "märz", "marz", "marzo", "março", "maart", "marca", "březen", "března", "mart", "maaliskuuta", "marts", "марта", "березня", "март"],
  ["avril", "abril", "aprile", "kwietnia", "duben", "dubna", "nisan", "huhtikuuta", "april", "апреля", "квітня", "април"],
  ["mai", "mayo", "maggio", "maio", "mei", "maja", "květen", "května", "mayıs", "toukokuuta", "maj", "мая", "травня", "май"],
  ["juin", "juni", "junio", "giugno", "junho", "czerwca", "červen", "června", "haziran", "kesäkuuta", "июня", "червня", "юни"],
  ["juillet", "juli", "julio", "luglio", "julho", "lipca", "červenec", "července", "temmuz", "heinäkuuta", "июля", "липня", "юли"],
  ["août", "aout", "agosto", "augustus", "sierpnia", "srpen", "srpna", "ağustos", "elokuuta", "august", "augusti", "августа", "серпня", "август"],
  ["septembre", "septiembre", "settembre", "setembro", "wrzesień", "września", "září", "eylül", "syyskuuta", "september", "сентября", "вересня", "септември"],
  ["octobre", "oktober", "octubre", "ottobre", "outubro", "października", "říjen", "října", "ekim", "lokakuuta", "октября", "жовтня", "октомври"],
  ["novembre", "noviembre", "novembro", "listopada", "listopad", "listopadu", "kasım", "marraskuuta", "november", "ноября", "листопада", "ноември"],
  ["décembre", "decembre", "dezember", "diciembre", "dicembre", "dezembro", "grudnia", "prosinec", "prosince", "aralık", "joulukuuta", "december", "desember", "декабря", "грудня", "декември"],
];

const escape = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const monthOf = new Map();
MONTHS.forEach((names, index) => names.forEach((name) => monthOf.set(name, index + 1)));
FOREIGN_MONTHS.forEach((names, index) => names.forEach((name) => monthOf.set(name, index + 1)));
const ENGLISH = MONTHS.flat().sort((a, b) => b.length - a.length).map(escape).join("|");
const FOREIGN = FOREIGN_MONTHS.flat().flatMap((name) => [name, name[0].toUpperCase() + name.slice(1)]).sort((a, b) => b.length - a.length).map(escape).join("|");
const MONTH = `(?:(?:${ENGLISH})\\.?|${FOREIGN})`;
const DAY = "(\\d{1,2})(?:st|nd|rd|th|er|º|°)?\\.?";
const YEAR = "(\\d{4})";
const L = "(?<![\\p{L}\\p{N}.,])";
const R = "(?![\\p{L}\\p{N}])";

const SOURCE_PATTERNS = [
  { pattern: new RegExp(`${L}${YEAR}-(\\d{1,2})-(\\d{1,2})${R}`, "gu"), parts: ["y", "m", "d"] },
  { pattern: new RegExp(`${L}${DAY}(?:\\s+of)?\\s+(${MONTH}),?\\s+${YEAR}${R}`, "gu"), parts: ["d", "m", "y"] },
  { pattern: new RegExp(`${L}${DAY}\\s+de\\s+(${MONTH})\\s+(?:de|del)\\s+${YEAR}${R}`, "gu"), parts: ["d", "m", "y"] },
  { pattern: new RegExp(`${L}(${MONTH})\\s+${DAY},?\\s+${YEAR}${R}`, "gu"), parts: ["m", "d", "y"] },
  { pattern: new RegExp(`${L}(\\d{1,2})\\.(\\d{1,2})\\.${YEAR}${R}`, "gu"), parts: ["d", "m", "y"] },
  { pattern: new RegExp(`${L}(\\d{1,2})/(\\d{1,2})/${YEAR}${R}`, "gu"), parts: ["a", "b", "y"] },
  { pattern: new RegExp(`${L}(${MONTH}),?\\s+(?:of\\s+|de\\s+)?${YEAR}${R}`, "gu"), parts: ["m", "y"] },
  { pattern: new RegExp(`${L}${DAY}(?:\\s+of|\\s+de)?\\s+(${MONTH})${R}`, "gu"), parts: ["d", "m"] },
  { pattern: new RegExp(`${L}(${MONTH})\\s+${DAY}${R}`, "gu"), parts: ["m", "d"] },
];

const DAYS_IN_MONTH = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

function possible(date) {
  if (date.m !== undefined && (date.m < 1 || date.m > 12)) return false;
  if (date.d !== undefined && (date.d < 1 || date.d > (date.m ? DAYS_IN_MONTH[date.m - 1] : 31))) return false;
  return true;
}

function monthNumber(token) {
  const name = token.replace(/\.$/, "");
  return monthOf.get(name) ?? monthOf.get(name.toLowerCase()) ?? monthOf.get(name[0].toUpperCase() + name.slice(1).toLowerCase());
}

function scanDates(source) {
  let text = String(source ?? "").replace(/\[cite:[^\]]+\]|https?:\/\/\S+|\]\([^)\s]+\)/g, (token) => " ".repeat(token.length));
  const found = [];
  for (const { pattern, parts } of SOURCE_PATTERNS) {
    pattern.lastIndex = 0;
    text = text.replace(pattern, (whole, ...groups) => {
      const start = groups[parts.length];
      const values = {};
      parts.forEach((part, index) => {
        const raw = groups[index];
        values[part] = part === "m" && /\D/.test(raw) ? monthNumber(raw) : Number(raw);
      });
      const span = { start, end: start + whole.length, text: whole };
      if (parts.includes("a")) {
        const options = [{ d: values.a, m: values.b, y: values.y }, { m: values.a, d: values.b, y: values.y }].filter(possible);
        if (options.length) found.push({ ...span, options, monthWord: null });
      } else {
        const date = Object.fromEntries(Object.entries(values).filter(([, value]) => value !== undefined));
        const monthIndex = parts.indexOf("m");
        const monthWord = /\D/.test(groups[monthIndex]) ? groups[monthIndex] : null;
        if (date.m !== undefined && possible(date)) found.push({ ...span, options: [date], monthWord });
      }
      return " ".repeat(whole.length);
    });
  }
  return found;
}

export function sourceDates(source) {
  return scanDates(source).map((match) => match.options);
}

const ZH_TOKEN = /(?<![\d.,／/:：\-–~～])(\d+)(\s*)([年月日])(?![龄期])/gu;
const ZH_TRAILING_YEAR = /^\s*(\d{4})(?![\d.,年月日])/u;
const ZH_LEADING_NUMBER = /(?<![\d.,／/:：\-–~～])(\d{1,4})\s+$/u;
const ZH_RANK = { 年: 0, 月: 1, 日: 2 };
const ZH_PART = { 年: "y", 月: "m", 日: "d" };

function zhRuns(target) {
  const runs = [];
  let run = null;
  for (const match of target.matchAll(ZH_TOKEN)) {
    const unit = match[3];
    const token = { start: match.index, end: match.index + match[0].length, value: Number(match[1]), unit, spaced: match[2].length > 0 };
    const joined = run && /^\s*$/u.test(target.slice(run.end, token.start)) && ZH_RANK[unit] > ZH_RANK[run.tokens.at(-1).unit];
    if (joined) {
      run.tokens.push(token);
      run.end = token.end;
    } else {
      run = { start: token.start, end: token.end, tokens: [token] };
      runs.push(run);
    }
  }
  return runs.map((entry) => {
    const date = {};
    for (const token of entry.tokens) date[ZH_PART[token.unit]] = token.value;
    const trailing = ZH_TRAILING_YEAR.exec(target.slice(entry.end));
    const leading = ZH_LEADING_NUMBER.exec(target.slice(Math.max(0, entry.start - 6), entry.start));
    const start = leading ? entry.start - leading[0].length : entry.start;
    const end = trailing ? entry.end + trailing[0].length : entry.end;
    const extra = [...(leading ? [Number(leading[1])] : []), ...(trailing ? [Number(trailing[1])] : [])];
    return {
      start,
      end,
      text: target.slice(start, end),
      date,
      numbers: [...entry.tokens.map((token) => token.value), ...extra],
      spaced: entry.tokens.some((token) => token.spaced) || /\s/u.test(target.slice(entry.start, entry.end)),
      parts: entry.tokens.length + extra.length,
    };
  });
}

const RU_GENITIVE = ["января", "февраля", "марта", "апреля", "мая", "июня", "июля", "августа", "сентября", "октября", "ноября", "декабря"];
const RU_DAY_MONTH = new RegExp(`(?<![\\p{L}\\p{N}.,])(\\d{1,4})\\s+(${RU_GENITIVE.join("|")})(?:\\s+(\\d{1,4}))?(?![\\p{L}\\p{N}])`, "giu");
const RU_NUMERIC = /(?<![\p{L}\p{N}.,])(\d{1,2})\.(\d{1,2})\.(\d{4})(?![\p{L}\p{N}]|\.\d)/gu;

function ruRuns(target) {
  const runs = [];
  for (const match of target.matchAll(RU_DAY_MONTH)) {
    const trailing = match[3];
    const date = { d: Number(match[1]), m: RU_GENITIVE.indexOf(match[2].toLowerCase()) + 1 };
    if (trailing && trailing.length === 4) date.y = Number(trailing);
    const numbers = [Number(match[1]), ...(trailing ? [Number(trailing)] : [])];
    const end = match.index + match[0].length;
    runs.push({ start: match.index, end, text: match[0], date, numbers, parts: 2 + (date.y ? 1 : 0), spaced: true, month: date.m, repairable: true });
  }
  for (const match of target.matchAll(RU_NUMERIC)) {
    const date = { d: Number(match[1]), m: Number(match[2]), y: Number(match[3]) };
    if (!possible(date)) continue;
    runs.push({ start: match.index, end: match.index + match[0].length, text: match[0], date, numbers: [date.d, date.m, date.y], parts: 3, spaced: false, repairable: false });
  }
  return runs.sort((a, b) => a.start - b.start);
}

export function dateLocaleOf(locale) {
  const code = typeof locale === "string" ? locale : locale?.code;
  return code === "zh-Hans" || code === "ru" ? code : null;
}

function targetRuns(target, code) {
  return code === "zh-Hans" ? zhRuns(target) : code === "ru" ? ruRuns(target) : [];
}

const COMPONENTS = ["y", "m", "d"];

function agrees(source, date) {
  let shared = 0;
  for (const part of COMPONENTS) {
    if (date[part] === undefined) continue;
    if (source[part] === undefined) {
      if (COMPONENTS.some((other) => other !== part && source[other] === date[part])) return false;
      continue;
    }
    if (source[part] !== date[part]) return false;
    shared += 1;
  }
  return shared > 0;
}

const numbersOf = (date) => new Set(COMPONENTS.flatMap((part) => (date[part] === undefined ? [] : [date[part]])));

function judgeRun(run, dates, code) {
  const single = run.parts < 2;
  if (single) {
    if (code === "zh-Hans" && run.date.m !== undefined && !possible({ m: run.date.m })) return "impossible";
    return null;
  }
  if (!possible(run.date)) return "impossible";
  const alternatives = dates.flat();
  if (!alternatives.length || alternatives.some((date) => agrees(date, run.date))) return null;
  const drawn = alternatives.some((date) => {
    const pool = numbersOf(date);
    return run.numbers.every((value) => pool.has(value));
  });
  return drawn ? "mismatch" : null;
}

export function checkDates({ source, target, locale }) {
  const code = dateLocaleOf(locale);
  if (!code || typeof target !== "string") return { impossible: [], mismatched: [] };
  const dates = sourceDates(source);
  const impossible = [];
  const mismatched = [];
  for (const run of targetRuns(target, code)) {
    const verdict = judgeRun(run, dates, code);
    if (verdict === "impossible") impossible.push(run.text.trim());
    else if (verdict === "mismatch") mismatched.push(run.text.trim());
  }
  return { impossible, mismatched };
}

export function renderDate(date, locale, { spaced = false, yearWord = false } = {}) {
  const code = dateLocaleOf(locale);
  if (code === "ru") return `${date.d} ${RU_GENITIVE[date.m - 1]}${date.y ? ` ${date.y}${yearWord ? " года" : ""}` : ""}`;
  const gap = spaced ? " " : "";
  const parts = [];
  if (date.y !== undefined) parts.push(`${date.y}${gap}年`);
  parts.push(`${date.m}${gap}月`);
  if (date.d !== undefined) parts.push(`${date.d}${gap}日`);
  return parts.join(gap);
}

const YEARLESS_WORDS = new Set(["May", "Mar", "Mars", "mars", "Mart", "mart", "august"]);

export function protectableDates(text, locale) {
  const code = dateLocaleOf(locale);
  if (!code) return [];
  return scanDates(text)
    .filter((match) => match.monthWord !== null && match.options.length === 1)
    .flatMap(({ start, end, text: original, options: [date], monthWord }) => {
      if (date.y !== undefined && (date.y < 1000 || date.y > 2999)) return [];
      if (date.y === undefined && (date.d === undefined || YEARLESS_WORDS.has(monthWord.replace(/\.$/, "")))) return [];
      if (code === "ru" && date.d === undefined) return [];
      return [{ start, end, text: original, date }];
    })
    .sort((a, b) => a.start - b.start);
}

function repairCandidate(run, dates, code) {
  if (code === "ru" && !run.repairable) return null;
  const found = new Map();
  for (const date of dates.flat()) {
    if (code === "ru" && date.d === undefined) continue;
    if (date.y === undefined && date.d === undefined) continue;
    const pool = numbersOf(date);
    if (!run.numbers.every((value) => pool.has(value))) continue;
    if (date.y !== undefined && !run.numbers.includes(date.y)) continue;
    if (date.d !== undefined && !run.numbers.includes(date.d)) continue;
    found.set(JSON.stringify([date.y, date.m, date.d]), date);
  }
  return found.size === 1 ? [...found.values()][0] : null;
}

export function repairDates({ source, target, locale }) {
  const code = dateLocaleOf(locale);
  if (!code || typeof target !== "string") return { target, repaired: [] };
  const dates = sourceDates(source);
  if (!dates.length) return { target, repaired: [] };
  const edits = [];
  for (const run of targetRuns(target, code)) {
    if (!judgeRun(run, dates, code)) continue;
    const date = repairCandidate(run, dates, code);
    if (!date) continue;
    const replacement = renderDate(date, code, { spaced: run.spaced });
    if (replacement !== run.text) edits.push({ start: run.start, end: run.end, from: run.text, to: replacement });
  }
  if (!edits.length) return { target, repaired: [] };
  let out = "";
  let at = 0;
  for (const edit of edits) {
    if (edit.start < at) continue;
    out += target.slice(at, edit.start) + edit.to;
    at = edit.end;
  }
  out += target.slice(at);
  const defects = (text) => {
    const found = checkDates({ source, target: text, locale });
    return found.impossible.length + found.mismatched.length;
  };
  if (defects(out) >= defects(target)) return { target, repaired: [] };
  return { target: out, repaired: edits.map(({ from, to }) => ({ from, to })) };
}
