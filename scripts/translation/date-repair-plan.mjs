import { createHash } from "node:crypto";

import { checkDates, dateLocaleOf, repairDates } from "./dates.mjs";
import { resolveLocale } from "./locales.mjs";
import { BLOCKING_DEFECTS, DEFECT_CODES, validateSegment } from "./validate.mjs";

export const DATE_REPAIR_OPERATION = "repair-scrambled-dates";
export const DATE_RETRANSLATE_OPERATION = "retranslate-scrambled-dates";

export const DATE_REPAIR_OUTCOMES = Object.freeze({
  REPAIRED: "repaired",
  HELD_APPROVED: "held-approved",
  HELD_LOCKED: "held-locked",
  NO_SINGLE_DATE: "no-single-date",
  PARTLY_REPAIRABLE: "partly-repairable",
  NEW_DEFECT: "new-defect",
});

const digest = (value) => createHash("sha256").update(value).digest("hex");

function blockingOf(source, target, locale) {
  return new Set(validateSegment({ source, target, locale }).defects.filter((code) => BLOCKING_DEFECTS.includes(code) && code !== DEFECT_CODES.DATE_MISMATCH));
}

function dateDefects(source, target, code) {
  const found = checkDates({ source, target, locale: code });
  return [...found.impossible, ...found.mismatched, ...found.stray, ...found.miscounted];
}

export function judgeDateRepair({ locale, source, target, held = null }) {
  const code = dateLocaleOf(locale);
  if (!code) return null;
  const found = dateDefects(source, target, code);
  if (found.length === 0) return null;
  if (held === "approved") return { outcome: DATE_REPAIR_OUTCOMES.HELD_APPROVED, found };
  if (held === "locked") return { outcome: DATE_REPAIR_OUTCOMES.HELD_LOCKED, found };
  const repair = repairDates({ source, target, locale: code });
  if (repair.target === target) return { outcome: DATE_REPAIR_OUTCOMES.NO_SINGLE_DATE, found };
  const left = dateDefects(source, repair.target, code);
  if (left.length > 0) return { outcome: DATE_REPAIR_OUTCOMES.PARTLY_REPAIRABLE, found, left };
  const before = blockingOf(source, target, resolveLocale(code));
  const added = [...blockingOf(source, repair.target, resolveLocale(code))].filter((defect) => !before.has(defect));
  if (added.length > 0) return { outcome: DATE_REPAIR_OUTCOMES.NEW_DEFECT, found, added };
  return { outcome: DATE_REPAIR_OUTCOMES.REPAIRED, found, to: repair.target, edits: repair.repaired };
}

export function planDateRepairs({ locale, rows, held = new Map() }) {
  const counts = Object.fromEntries(Object.values(DATE_REPAIR_OUTCOMES).map((outcome) => [outcome, 0]));
  const repairs = [];
  const remaining = [];
  let defective = 0;
  for (const row of [...rows].sort((a, b) => (a.hash < b.hash ? -1 : a.hash > b.hash ? 1 : 0))) {
    const verdict = judgeDateRepair({ locale, source: row.source, target: row.target, held: held.get(row.hash) ?? null });
    if (!verdict) continue;
    defective += 1;
    counts[verdict.outcome] += 1;
    if (verdict.outcome === DATE_REPAIR_OUTCOMES.REPAIRED) repairs.push({ hash: row.hash, from: row.target, to: verdict.to, edits: verdict.edits });
    else remaining.push({ hash: row.hash, outcome: verdict.outcome, found: verdict.found });
  }
  return { locale, scanned: rows.length, defective, counts, repairs, remaining };
}

export function dateRepairPlanDigest({ deployment, plans }) {
  return digest(JSON.stringify({
    operation: DATE_REPAIR_OPERATION,
    deployment,
    plans: plans.map((plan) => ({ locale: plan.locale, repairs: plan.repairs.map((repair) => [repair.hash, digest(repair.from), digest(repair.to)]) })),
  }));
}

export function retranslationCandidates(plan) {
  return plan.remaining.filter((entry) => entry.outcome !== DATE_REPAIR_OUTCOMES.HELD_APPROVED && entry.outcome !== DATE_REPAIR_OUTCOMES.HELD_LOCKED);
}

export function dateRetranslatePlanDigest({ deployment, plans }) {
  return digest(JSON.stringify({
    operation: DATE_RETRANSLATE_OPERATION,
    deployment,
    plans: plans.map((plan) => ({ locale: plan.locale, paragraphs: plan.paragraphs.map((entry) => [entry.hash, digest(entry.target)]), records: plan.records, sent: [...plan.sent].sort() })),
  }));
}
