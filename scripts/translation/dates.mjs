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

const AMBIGUOUS_MONTHS = new Map([["listopad", [11, 10]], ["listopada", [11, 10]], ["listopadu", [11, 10]], ["nisan", [4]]]);

const escape = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const monthOf = new Map();
MONTHS.forEach((names, index) => names.forEach((name) => monthOf.set(name, index + 1)));
FOREIGN_MONTHS.forEach((names, index) => names.forEach((name) => monthOf.set(name, index + 1)));
const ENGLISH_NAMES = new Set(MONTHS.flat());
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
  { pattern: new RegExp(`${L}(\\d{1,2})-(${MONTH})-${YEAR}${R}`, "gu"), parts: ["d", "m", "y"] },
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
  if (date.y !== undefined && date.y > 9999) return false;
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
        if (options.length) found.push({ ...span, options, monthWord: null, ambiguous: false });
      } else {
        const date = Object.fromEntries(Object.entries(values).filter(([, value]) => value !== undefined));
        const monthIndex = parts.indexOf("m");
        const monthWord = /\D/.test(groups[monthIndex]) ? groups[monthIndex] : null;
        const readings = monthWord ? AMBIGUOUS_MONTHS.get(monthWord.replace(/\.$/, "").toLowerCase()) : undefined;
        const options = date.m === undefined ? [] : (readings ? readings.map((m) => ({ ...date, m })) : [date]).filter(possible);
        if (options.length) found.push({ ...span, options, monthWord, ambiguous: Boolean(readings) });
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
      core: { start: entry.start, end: entry.end, parts: entry.tokens.length },
      leading: leading ? Number(leading[1]) : null,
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
    const parts = 2 + (date.y ? 1 : 0);
    runs.push({ start: match.index, end, text: match[0], date, numbers, parts, spaced: true, month: date.m, repairable: true, core: { start: match.index, end, parts }, leading: null });
  }
  for (const match of target.matchAll(RU_NUMERIC)) {
    const date = { d: Number(match[1]), m: Number(match[2]), y: Number(match[3]) };
    if (!possible(date)) continue;
    const end = match.index + match[0].length;
    runs.push({ start: match.index, end, text: match[0], date, numbers: [date.d, date.m, date.y], parts: 3, spaced: false, repairable: false, core: { start: match.index, end, parts: 3 }, leading: null });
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

const sameDate = (a, b) => COMPONENTS.every((part) => a[part] === b[part]);
const dateKey = (date) => JSON.stringify(COMPONENTS.map((part) => date[part] ?? null));

const ZH_UNIT_AFTER = /^[ \t]*[年月日号](?=$|[^\p{Script=Han}]|[起前后至到的以来止时为底初末生开在发颁通实公签宣被将由正已首])/u;
const ZH_YEAR_BEFORE = /(\d{1,4})[ \t]*年[ \t]*$/u;
const ZH_LONE_YEAR_BEFORE = /(?<![\p{Script=Han}\p{N}])年[ \t]*$/u;
const ORPHAN_BEFORE = /(?<![\p{N}.,／/:：\-–~～])(\d{1,4})[ \t]*$/u;
const RU_YEAR_KEPT = /^[ \t]*(?:года(?![\p{L}])|г\.)/u;
const RU_YEAR_OTHER = /^[ \t]*(?:(?:году|годом|год)(?![\p{L}])|гг\.|г(?![\p{L}.]))/u;
const RU_YEAR_DOUBLED = /^[ \t]*(?:года(?![\p{L}])|г\.)([ \t]*(?:(?:года|году|годом|год)(?![\p{L}])|гг\.|г\.|г(?![\p{L}.])))/u;

const componentOf = (date, value) => COMPONENTS.some((part) => date[part] === value);

function strayAround(target, run, code, rendered) {
  const before = target.slice(0, run.core.start);
  const after = target.slice(run.core.end);
  const orphan = code === "ru" ? ORPHAN_BEFORE.exec(before) : null;
  const leading = run.leading ?? (orphan ? Number(orphan[1]) : null);
  if (leading !== null && componentOf(rendered, leading)) return true;
  if (code === "zh-Hans") {
    if (ZH_UNIT_AFTER.test(after)) return true;
    if (rendered.y !== undefined && /年[ \t]*$/u.test(before)) return true;
    return false;
  }
  return rendered.y !== undefined && RU_YEAR_DOUBLED.test(after);
}

function renderedPattern(date, code) {
  if (code === "ru") {
    const month = `0?${date.d}\\s+${RU_GENITIVE[date.m - 1]}`;
    return new RegExp(`(?<![\\p{N}])${date.y === undefined ? `${month}(?!\\s+\\d)` : `${month}\\s+${date.y}(?![\\p{N}])`}`, "giu");
  }
  const monthDay = `0?${date.m}\\s*月${date.d === undefined ? "(?!\\s*\\d+\\s*日)" : `\\s*0?${date.d}\\s*日`}`;
  return new RegExp(date.y === undefined ? `(?<![\\d年]\\s*)(?<!\\d)${monthDay}` : `(?<!\\d)${date.y}\\s*年\\s*${monthDay}`, "gu");
}

function countRendered(target, date, code, texts) {
  const spans = [...target.matchAll(renderedPattern(date, code))].map((match) => [match.index, match.index + match[0].length]);
  let literal = 0;
  for (const text of texts) {
    for (let at = target.indexOf(text); at !== -1; at = target.indexOf(text, at + text.length)) {
      if (!spans.some(([start, end]) => start < at + text.length && at < end)) literal += 1;
    }
  }
  return { rendered: spans.length, literal };
}

export function checkDates({ source, target, locale }) {
  const code = dateLocaleOf(locale);
  if (!code || typeof target !== "string") return { impossible: [], mismatched: [], stray: [], miscounted: [] };
  const dates = sourceDates(source);
  const rendered = dates.flat();
  const impossible = [];
  const mismatched = [];
  const stray = [];
  const runs = targetRuns(target, code);
  for (const run of runs) {
    const verdict = judgeRun(run, dates, code);
    if (verdict === "impossible") impossible.push(run.text.trim());
    else if (verdict === "mismatch") mismatched.push(run.text.trim());
    else if (run.core.parts >= 2) {
      const match = rendered.find((date) => sameDate(date, run.date));
      if (match && strayAround(target, run, code, match)) stray.push(target.slice(Math.max(0, run.core.start - 6), Math.min(target.length, run.core.end + 6)).trim());
    }
  }
  const miscounted = [];
  const units = protectableDates(source, code);
  if (units.length >= 2) {
    const wanted = new Map();
    for (const unit of units) {
      const entry = wanted.get(dateKey(unit.date)) ?? { date: unit.date, count: 0, texts: new Set() };
      entry.count += 1;
      entry.texts.add(unit.text);
      wanted.set(dateKey(unit.date), entry);
    }
    for (const { date, count, texts } of wanted.values()) {
      const { rendered: found, literal } = countRendered(target, date, code, texts);
      if (found !== count && found + literal !== count) miscounted.push(renderDate(date, code));
    }
  }
  return { impossible, mismatched, stray, miscounted };
}

export function dateDefectCount(found) {
  return found.impossible.length + found.mismatched.length + found.stray.length + found.miscounted.length;
}

const sameOrphan = (orphan, date) => Boolean(orphan) && (orphan[1].length === 4 ? Number(orphan[1]) === date.y : Number(orphan[1]) === date.d);

export function absorbStrayUnits({ before, after, date, locale }) {
  const code = dateLocaleOf(locale);
  const orphan = ORPHAN_BEFORE.exec(before);
  if (code === "zh-Hans") {
    const year = ZH_YEAR_BEFORE.exec(before);
    let head = before;
    if (date.y !== undefined && year && Number(year[1]) === date.y) head = before.slice(0, year.index);
    else if (date.y !== undefined && ZH_LONE_YEAR_BEFORE.test(before)) head = before.replace(/年[ \t]*$/u, "");
    else if (sameOrphan(orphan, date)) head = before.slice(0, orphan.index);
    const unit = ZH_UNIT_AFTER.exec(after);
    return { before: head, after: unit ? after.slice(unit[0].length) : after, yearWord: false };
  }
  if (code !== "ru") return { before, after, yearWord: false };
  const head = sameOrphan(orphan, date) ? before.slice(0, orphan.index) : before;
  if (date.y === undefined) return { before: head, after, yearWord: false };
  const doubled = RU_YEAR_DOUBLED.exec(after);
  if (doubled) return { before: head, after: after.slice(doubled[0].length), yearWord: true };
  if (RU_YEAR_KEPT.test(after)) return { before: head, after, yearWord: false };
  const other = RU_YEAR_OTHER.exec(after);
  return { before: head, after: other ? after.slice(other[0].length) : after, yearWord: true };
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

const RANGE_JOIN = "(?:[ \\t]*[-‐‑–\u2014~～][ \\t]*|\\s+(?:to|through|thru|until|till|and|or|&)\\s+)";
const ORDINAL = "(?:st|nd|rd|th)?";
const RANGE_BEFORE = new RegExp(`(?:(?<![\\p{N}.,])\\d{1,2}${ORDINAL}|(?<![\\p{L}]|\\p{N}[ \\t]*)${MONTH})${RANGE_JOIN}$`, "u");
const RANGE_AFTER = new RegExp(`^${RANGE_JOIN}\\d{1,2}${ORDINAL}(?![\\p{N}])(?!\\s+(?:of\\s+)?${MONTH})`, "u");
const PRECEDING_LATIN = /(\p{Script=Latin}[\p{L}\p{M}\p{N}'’]*)[-‐]?[ \t]*$/u;

export function precedingLatinWord(text) {
  return PRECEDING_LATIN.exec(text)?.[1] ?? null;
}

export function protectableDates(text, locale) {
  const code = dateLocaleOf(locale);
  if (!code) return [];
  return scanDates(text)
    .filter((match) => match.monthWord !== null && match.options.length === 1 && !match.ambiguous)
    .flatMap(({ start, end, text: original, options: [date], monthWord }) => {
      if (date.y !== undefined && (date.y < 1000 || date.y > 2999)) return [];
      if (date.y === undefined && (date.d === undefined || YEARLESS_WORDS.has(monthWord.replace(/\.$/, "")))) return [];
      if (code === "ru" && date.d === undefined) return [];
      if (RANGE_BEFORE.test(text.slice(0, start)) || RANGE_AFTER.test(text.slice(end))) return [];
      const english = ENGLISH_NAMES.has(monthWord.replace(/\.$/, ""));
      return [{ start, end, text: original, date, english, precedingWord: precedingLatinWord(text.slice(0, start)) }];
    })
    .sort((a, b) => a.start - b.start);
}

function repairCandidate(run, matches, code) {
  if (code === "ru" && !run.repairable) return null;
  const found = new Map();
  for (const { date, ambiguous } of matches.flatMap((match) => match.options.map((date) => ({ date, ambiguous: match.ambiguous })))) {
    if (code === "ru" && date.d === undefined) continue;
    if (date.y === undefined && date.d === undefined) continue;
    const pool = numbersOf(date);
    if (!run.numbers.every((value) => pool.has(value))) continue;
    if (date.y !== undefined && !run.numbers.includes(date.y)) continue;
    if (date.d !== undefined && !run.numbers.includes(date.d)) continue;
    if (ambiguous) return null;
    found.set(dateKey(date), date);
  }
  return found.size === 1 ? [...found.values()][0] : null;
}

export function repairDates({ source, target, locale }) {
  const code = dateLocaleOf(locale);
  if (!code || typeof target !== "string") return { target, repaired: [] };
  const matches = scanDates(source);
  const dates = matches.map((match) => match.options);
  if (!dates.length) return { target, repaired: [] };
  const edits = [];
  for (const run of targetRuns(target, code)) {
    if (!judgeRun(run, dates, code)) continue;
    const date = repairCandidate(run, matches, code);
    if (!date) continue;
    const replacement = renderDate(date, code, { spaced: run.spaced });
    const unit = code === "zh-Hans" && date.d !== undefined ? ZH_UNIT_AFTER.exec(target.slice(run.end)) : null;
    const end = run.end + (unit ? unit[0].length : 0);
    if (replacement !== target.slice(run.start, end)) edits.push({ start: run.start, end, from: target.slice(run.start, end), to: replacement });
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
  const defects = (text) => dateDefectCount(checkDates({ source, target: text, locale }));
  if (defects(out) >= defects(target)) return { target, repaired: [] };
  return { target: out, repaired: edits.map(({ from, to }) => ({ from, to })) };
}
