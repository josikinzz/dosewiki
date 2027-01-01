import { callOpenRouterChat } from "../lib/openrouter-sdk.mjs";
import { buildBatchPrompt } from "./locales.mjs";
import { markupTokens, validateMarkupStructure } from "./markup.mjs";
import { validateSegment, isBlocking, parseModelJson, DEFECT_CODES } from "./validate.mjs";
import { inflectsRenderings } from "./glossary-use.mjs";
import { absorbStrayUnits, precedingLatinWord, protectableDates, renderDate, repairDates } from "./dates.mjs";

export const DEFAULT_MODEL = "z-ai/glm-5.3-flash";
export const APP_TITLE = "dose.wiki locale translation";
export const DEFAULT_BATCH_CHARS = 6000;

export const MAX_ATTEMPTS = 12;
const TRANSPORT_ATTEMPTS = 4;

const ATTEMPT_TIMEOUT_MS = 180_000;

const PROTECTED_TOKEN_PREFIX = "{{DWPROTECT";

function alphabeticIndex(index) {
  let value = index + 1;
  let label = "";
  while (value > 0) {
    value -= 1;
    label = String.fromCharCode(97 + (value % 26)) + label;
    value = Math.floor(value / 26);
  }
  return label;
}

const DATE_TOKEN = /(?:\{\{|｛｛)\s*DWDATE\s*([A-Za-z]+)\s*(?:\}\}|｝｝)/gi;
const NEXT_DATE_TOKEN = new RegExp(DATE_TOKEN.source, "i");
const HAN_DIGIT_GAP = /\p{Script=Han}[ \t]+\d|\d[ \t]+\p{Script=Han}/u;

function keepsSourceSpelling(entry, before) {
  const word = precedingLatinWord(before);
  return word !== null && (!entry.english || word === entry.precedingWord);
}

function restoreDates(text, byLabel, locale) {
  const spaced = HAN_DIGIT_GAP.test(text.replace(DATE_TOKEN, "0"));
  let out = "";
  let rest = text;
  for (let match = NEXT_DATE_TOKEN.exec(rest); match; match = NEXT_DATE_TOKEN.exec(rest)) {
    const entry = byLabel.get(match[1].toUpperCase());
    const before = out + rest.slice(0, match.index);
    const after = rest.slice(match.index + match[0].length);
    if (!entry) {
      out = before + match[0];
      rest = after;
    } else if (keepsSourceSpelling(entry, before)) {
      out = before + entry.text;
      rest = after;
    } else {
      const fixed = absorbStrayUnits({ before, after, date: entry.date, locale });
      out = fixed.before + renderDate(entry.date, locale, { spaced, yearWord: fixed.yearWord });
      rest = fixed.after;
    }
  }
  return out + rest;
}

export function protectModelTokens(source, { markup = false, locale = null } = {}) {
  const replacements = [];
  const dates = [];
  const nextLabel = () => alphabeticIndex(replacements.length + dates.length).toUpperCase();
  const protect = (value) => {
    const token = `${PROTECTED_TOKEN_PREFIX}${nextLabel()}}}`;
    replacements.push([token, value]);
    return token;
  };

  let protectedSource = source
    .replace(/\{\{\s*[A-Za-z0-9_]+\s*\}\}/g, protect)
    .replace(/\[cite:[^\]]+\]|\[citation-needed\]/g, protect)
    .replace(/(?<=\])\((?=[^)\s]*[/:#.])[^)\s]+(?:\s+"[^"]*")?\)/g, protect);

  if (markup === true) {
    for (const token of new Set(markupTokens(protectedSource, { exact: true }))) {
      protectedSource = protectedSource.replaceAll(token, () => protect(token));
    }
  }

  let dated = "";
  let at = 0;
  for (const found of protectableDates(protectedSource, locale)) {
    const label = nextLabel();
    dates.push({ label, text: found.text, date: found.date, english: found.english, precedingWord: found.precedingWord });
    dated += `${protectedSource.slice(at, found.start)}{{DWDATE${label}}}`;
    at = found.end;
  }
  protectedSource = dated + protectedSource.slice(at);

  protectedSource = protectedSource
    .replace(/\bT[+~-]?\d+:\d{2}(?::\d{2})?\b/g, protect)
    .replace(/\b(\d+(?:st|nd|rd|th)|(?:18|19|20)\d0s)\b|\b(?:\d+[A-Za-z]|[A-Za-z]+\d|\d+-[A-Z])[A-Za-z\d]*(?:-[A-Z\d][A-Za-z\d]*)*\b|[０-９\d]+(?:[.,][０-９\d]+)*/g,
      (value, ordinalOrDecade) => ordinalOrDecade ?? protect(value));

  const byLabel = new Map(dates.map((entry) => [entry.label, entry]));
  return {
    source: protectedSource,
    restore(target) {
      let restored = target;
      for (const [token, value] of [...replacements].reverse()) {
        const label = token.slice(PROTECTED_TOKEN_PREFIX.length, -2);
        const variant = new RegExp(`(?:\\{\\{|｛｛)\\s*DWPROTECT\\s*${label}\\s*(?:\\}\\}|｝｝)`, "gi");
        restored = restored.replace(variant, value);
      }
      return byLabel.size === 0 ? restored : restoreDates(restored, byLabel, locale);
    },
  };
}

export class TranslationTransportError extends Error {
  constructor(cause) {
    const detail = cause instanceof Error ? cause.message : String(cause?.message ?? cause);
    super(`Provider request failed: ${detail}`, { cause });
    this.name = "TranslationTransportError";
    this.code = DEFECT_CODES.TRANSPORT_FAILURE;
    this.status = typeof cause?.status === "number" ? cause.status : null;
    this.retryable = Boolean(cause?.retryable);
  }
}

function sleep(ms, signal) {
  signal?.throwIfAborted();
  return new Promise((resolve, reject) => {
    const onAbort = () => {
      clearTimeout(timer);
      reject(signal.reason);
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

async function withDeadline(request, ms, signal) {
  signal?.throwIfAborted();
  const controller = new AbortController();
  const onAbort = () => controller.abort(signal.reason);
  signal?.addEventListener("abort", onAbort, { once: true });
  const timer = setTimeout(
    () => controller.abort(Object.assign(new Error(`request exceeded ${ms}ms`), { retryable: true })),
    ms,
  );
  let rejectOnAbort;
  try {
    return await new Promise((resolve, reject) => {
      rejectOnAbort = () => reject(controller.signal.reason);
      controller.signal.addEventListener("abort", rejectOnAbort, { once: true });
      Promise.resolve().then(() => {
        controller.signal.throwIfAborted();
        return request(controller.signal);
      }).then(resolve, reject);
    });
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", onAbort);
    controller.signal.removeEventListener("abort", rejectOnAbort);
  }
}

export function planBatches(units, batchChars = DEFAULT_BATCH_CHARS) {
  const batches = [];
  const open = new Map();

  for (const unit of units) {
    if (unit.page?.kind === "report" || unit.page?.kind === "library") {
      const current = open.get("document");
      if (current && (current.slug !== unit.page.slug || current.title !== unit.page.title ||
          current.kind !== unit.page.kind || current.contextClass !== unit.contextClass ||
          current.chars + unit.source.length > batchChars || current.units.length >= 40)) {
        batches.push(current.units);
        open.delete("document");
      }
      const batch = open.get("document") ?? { ...unit.page, contextClass: unit.contextClass, units: [], chars: 0 };
      batch.units.push(unit);
      batch.chars += unit.source.length;
      open.set("document", batch);
      continue;
    }
    if (unit.source.length >= batchChars) {
      batches.push([unit]);
      continue;
    }

    const key = unit.contextClass;
    const current = open.get(key);
    if (current && current.chars + unit.source.length <= batchChars && current.units.length < 40) {
      current.units.push(unit);
      current.chars += unit.source.length;
      continue;
    }

    if (current) batches.push(current.units);
    open.set(key, { units: [unit], chars: unit.source.length });
  }

  for (const current of open.values()) {
    if (current.units.length > 0) batches.push(current.units);
  }

  return batches;
}

export async function sendBatch({ locale, model, apiKey, userMessage, temperature = 0.2, signal, systemPrompt = locale.systemPrompt, appTitle = APP_TITLE }) {
  let lastError;
  for (let attempt = 1; attempt <= TRANSPORT_ATTEMPTS; attempt += 1) {
    signal?.throwIfAborted();
    try {
      return await withDeadline(
        (attemptSignal) => callOpenRouterChat({
          apiKey,
          appTitle,
          model,
          systemPrompt,
          userMessage,
          temperature,
          maxTokens: 16384,
          reasoningEffort: "low",
          excludeReasoning: true,
          signal: attemptSignal,
        }),
        ATTEMPT_TIMEOUT_MS,
        signal,
      );
    } catch (error) {
      signal?.throwIfAborted();
      lastError = error;
      if (!error?.retryable || attempt === TRANSPORT_ATTEMPTS) throw new TranslationTransportError(error);
      await sleep(1000 * 2 ** (attempt - 1) + Math.random() * 500, signal);
    }
  }
  throw new TranslationTransportError(lastError);
}

export async function translateBatch({ units, locale, glossary, glosses, kinds, uses = {}, styleGuide = null, model, apiKey, retryNote, temperature, signal }) {
  const idByHash = new Map(units.map((unit, index) => [unit.hash, `s${index}`]));
  const protections = new Map(units.map((unit) => [unit.hash, protectModelTokens(unit.source, { locale, markup: unit.markup })]));
  const payloadUnits = units.map((unit) => ({
    ...unit,
    originalSource: unit.source,
    source: protections.get(unit.hash).source,
    id: idByHash.get(unit.hash),
  }));
  const userMessage = buildBatchPrompt(locale, payloadUnits, { retryNote, glossary, glosses, kinds, uses, styleGuide });

  const response = await sendBatch({ locale, model, apiKey, userMessage, temperature, signal });

  const usage = {
    prompt: response.usage.promptTokens,
    completion: response.usage.completionTokens,
  };

  const parsed = parseModelJson(response.content);
  if (!parsed.ok) {
    return { usage, results: units.map((unit) => ({ unit, target: null, parseCode: parsed.code })) };
  }

  return {
    usage,
    results: payloadUnits.map((payloadUnit) => ({
      unit: units.find((unit) => unit.hash === payloadUnit.hash),
      target: typeof parsed.value[payloadUnit.id] !== "string"
        ? null
        : protections.get(payloadUnit.hash).restore(parsed.value[payloadUnit.id]),
      parseCode: typeof parsed.value[payloadUnit.id] !== "string" ? DEFECT_CODES.UNPARSABLE_OUTPUT : null,
    })),
  };
}

export function retryNoteFor(defects, { alternatives = false, inflects = false, locale } = {}) {
  const notes = [];
  if (defects.includes(DEFECT_CODES.NUMBER_MISMATCH)) {
    notes.push("a number, dose, or unit changed; copy every digit and unit exactly");
  }
  if (defects.includes(DEFECT_CODES.DATE_MISMATCH)) {
    notes.push("a date was scrambled or changed; keep each date's year, month and day exactly as the source states them, written in the target language's date order, and never move a day or year into the month position");
  }
  if (defects.includes(DEFECT_CODES.NUMBER_ORDER)) {
    notes.push("two doses or durations with the same unit swapped places; keep every number attached to the same word, tier, and unit as in the source, in the source order");
  }
  if (defects.includes(DEFECT_CODES.NUMBER_ADDED)) {
    notes.push("the translation introduced a number that is not in the source; do not add any digits, list numbers, dates, doses, or units");
  }
  if (defects.includes(DEFECT_CODES.SCRIPT_LEAK)) {
    notes.push((locale?.code ?? locale) === "zh-Hans"
      ? "a Traditional character appeared; emit Simplified characters only"
      : "characters from another script or a broken mixed-script word appeared; use only the target script and keep Latin proper nouns and chemical codes intact");
  }
  if (defects.includes(DEFECT_CODES.TOKEN_CORRUPTION)) {
    notes.push("a chemical code, social handle, ordinal, or decade was altered; copy chemical identifiers and handles verbatim");
  }
  if (defects.includes(DEFECT_CODES.CLINICAL_MISMATCH)) {
    notes.push("a clinical term was mistranslated (such as depressant as depressive, redose as overdose, psilocin as psilocybin, or anterograde as retrograde); preserve the exact pharmacological meaning");
  }
  if (defects.includes(DEFECT_CODES.CITATION_LOSS)) {
    notes.push("a [cite:...] marker was dropped or altered; reproduce every marker verbatim");
  }
  if (defects.includes(DEFECT_CODES.MARKUP_LOSS)) {
    notes.push("an inline [tag] was dropped, added, or altered; reproduce every bracket tag exactly");
  }
  if (defects.includes(DEFECT_CODES.GLOSSARY_MISS)) {
    if (inflects) {
      notes.push(alternatives
        ? "an approved glossary rendering was missed; use each required glossary rendering, or one of its listed alternatives, inflected for case and number as the sentence needs, without other synonyms"
        : "an approved glossary rendering was missed; use each required glossary target, inflected for case and number as the sentence needs, without synonyms");
    } else {
      notes.push(alternatives
        ? "an approved glossary rendering was missed; use each required glossary rendering exactly as provided, or one of its listed alternatives, without other synonyms or spelling changes"
        : "an approved glossary rendering was missed; use each required glossary target exactly as provided, without synonyms or spelling changes");
    }
  }
  if (defects.includes(DEFECT_CODES.REPEATED_PUNCTUATION)) {
    notes.push(["zh-Hans", "ja", "ko"].includes(locale?.code ?? locale)
      ? "a punctuation mark was doubled (such as ，，); write each full-width mark once"
      : "a punctuation mark was doubled; write each mark once");
  }
  if (defects.includes(DEFECT_CODES.PLACEHOLDER_LOSS)) {
    notes.push("a {{token}} was dropped or altered; copy every token exactly, braces included");
  }
  if (defects.includes(DEFECT_CODES.UNTRANSLATED)) {
    notes.push("the text came back untranslated");
  }
  if (defects.includes(DEFECT_CODES.LENGTH_BAND)) {
    notes.push("the output length was implausible; translate every clause without padding");
  }
  if (defects.includes(DEFECT_CODES.EMPTY_OUTPUT) || defects.includes(DEFECT_CODES.UNPARSABLE_OUTPUT)) {
    notes.push("the reply was empty or not valid JSON");
  }
  return notes.join("; ");
}

function repairedTarget(unit, target, locale) {
  return typeof target === "string" ? repairDates({ source: unit.source, target, locale }).target : target;
}

export async function translateBatchWithRetries({ units, locale, glossary, glosses, kinds, uses = {}, styleGuide = null, model, apiKey, onUsage, signal, schedule, onSettled, deadline }) {
  const request = schedule ?? ((task) => task());
  const attemptUnits = async (unitsToRun, attempt, retryNote, admit) => {
    signal?.throwIfAborted();
    const answer = await request(() => {
      if (admit && !admit()) return null;
      return translateBatch({
        units: unitsToRun,
        locale,
        glossary,
        glosses,
        kinds,
        uses,
        styleGuide,
        model,
        apiKey,
        retryNote,
        temperature: attempt === 1 ? 0.2 : 0,
        signal,
      });
    });
    signal?.throwIfAborted();
    if (answer === null) return null;
    onUsage?.(answer.usage, attempt);
    return answer.results;
  };
  const evaluate = (unit, target, parseCode) => {
    if (typeof target !== "string") return { defects: [parseCode ?? DEFECT_CODES.EMPTY_OUTPUT], details: {} };
    const result = validateSegment({ source: unit.source, target, locale, glossary, glossaryUses: uses, glossaryKinds: kinds, contextKind: unit.contextKind, markup: unit.markup });
    if (unit.markup && !result.defects.includes(DEFECT_CODES.MARKUP_LOSS) && !validateMarkupStructure(unit.source, target)) {
      result.defects.push(DEFECT_CODES.MARKUP_LOSS);
    }
    return result;
  };
  const verdictOf = (unit, target, evaluation, attempts) => ({
    unit,
    target: typeof target === "string" ? target : "",
    defects: evaluation.defects,
    details: evaluation.details,
    attempts,
  });
  const noteOptions = {
    locale,
    alternatives: Object.values(uses ?? {}).some((use) => (use?.variants ?? []).length > 0),
    inflects: inflectsRenderings(locale?.code),
  };

  let results;
  const firstStarted = Date.now();
  try {
    results = await attemptUnits(units, 1);
  } catch (error) {
    signal?.throwIfAborted();
    if (error instanceof TranslationTransportError) throw error;
    results = units.map((unit) => ({ unit, target: null, parseCode: DEFECT_CODES.UNPARSABLE_OUTPUT, error }));
  }
  const firstMs = Date.now() - firstStarted;

  const verdicts = new Array(results.length);
  const pending = [];
  const accepted = [];
  results.forEach((result, index) => {
    signal?.throwIfAborted();
    const target = repairedTarget(result.unit, result.target, locale);
    const evaluation = evaluate(result.unit, target, result.parseCode);
    if (isBlocking(evaluation.defects)) {
      pending.push({ index, unit: result.unit, target, evaluation });
      return;
    }
    verdicts[index] = verdictOf(result.unit, target, evaluation, 1);
    accepted.push(verdicts[index]);
  });
  if (accepted.length > 0) await onSettled?.(accepted);

  let retryMs = firstMs / Math.max(1, units.length);
  const retry = async ({ index, unit, target: firstTarget, evaluation: firstEvaluation }) => {
    let target = firstTarget;
    let evaluation = firstEvaluation;
    let attempts = 1;
    let lastMs;
    let deferred = false;
    const withinBudget = () => deadline === undefined || Date.now() + (lastMs ?? retryMs) < deadline;
    while (isBlocking(evaluation.defects) && attempts < MAX_ATTEMPTS) {
      signal?.throwIfAborted();
      if (!withinBudget()) {
        deferred = true;
        break;
      }
      let started = Date.now();
      try {
        const answer = await attemptUnits([unit], attempts + 1, retryNoteFor(evaluation.defects, noteOptions), () => {
          if (!withinBudget()) return false;
          started = Date.now();
          return true;
        });
        if (answer === null) {
          deferred = true;
          break;
        }
        attempts += 1;
        target = repairedTarget(unit, answer[0]?.target ?? null, locale);
        evaluation = evaluate(unit, target, answer[0]?.parseCode);
      } catch (error) {
        signal?.throwIfAborted();
        if (error instanceof TranslationTransportError) throw error;
        attempts += 1;
        evaluation = { defects: [DEFECT_CODES.UNPARSABLE_OUTPUT], details: {} };
      }
      lastMs = Date.now() - started;
      retryMs = lastMs;
    }
    verdicts[index] = deferred ? { ...verdictOf(unit, target, evaluation, attempts), deferred: true } : verdictOf(unit, target, evaluation, attempts);
    if (!deferred) await onSettled?.([verdicts[index]]);
  };

  if (schedule) {
    const settled = await Promise.allSettled(pending.map(retry));
    const failure = settled.find((outcome) => outcome.status === "rejected");
    if (failure) throw failure.reason;
  } else {
    for (const entry of pending) await retry(entry);
  }
  return verdicts;
}
