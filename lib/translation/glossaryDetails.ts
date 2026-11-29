import { matchCaseOf, type MatchCase } from "../../scripts/translation/glossary-use.mjs";

export type { MatchCase };

export const MATCH_CASE_OPTIONS: readonly MatchCase[] = ["auto", "exact", "any"];

export type GlossaryDetails = { variants: string[]; usageNote: string; reference: string; labelOnly: boolean; matchCase: MatchCase };

export type GlossaryDetailsInput = { variants?: unknown; usageNote?: unknown; reference?: unknown; labelOnly?: unknown; matchCase?: unknown };

export const GLOSSARY_DETAIL_LIMITS = { variants: 8, variantChars: 400, usageNoteChars: 500, referenceChars: 500 } as const;

export const EMPTY_GLOSSARY_DETAILS: GlossaryDetails = Object.freeze({ variants: [], usageNote: "", reference: "", labelOnly: false, matchCase: "auto" }) as GlossaryDetails;

export class GlossaryDetailsError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "GlossaryDetailsError";
  }
}

function hasControlCharacter(value: string): boolean {
  for (const character of value) {
    const code = character.codePointAt(0) ?? 0;
    if (code === 0x7f || (code < 0x20 && code !== 0x09 && code !== 0x0a && code !== 0x0d)) return true;
  }
  return false;
}

function text(value: unknown, label: string, max: number): string {
  if (value === undefined || value === null) return "";
  if (typeof value !== "string") throw new GlossaryDetailsError(`${label} must be text.`);
  const trimmed = value.trim();
  if (trimmed.length > max) throw new GlossaryDetailsError(`${label} is longer than ${max} characters.`);
  if (hasControlCharacter(trimmed)) throw new GlossaryDetailsError(`${label} contains a control character.`);
  return trimmed;
}

export function normalizeGlossaryDetails(input: GlossaryDetailsInput | null | undefined, target = ""): GlossaryDetails {
  const raw = input ?? {};
  if (raw.variants !== undefined && raw.variants !== null && !Array.isArray(raw.variants)) {
    throw new GlossaryDetailsError("Accepted variants must be a list.");
  }
  const canonical = target.trim();
  const variants: string[] = [];
  for (const value of (raw.variants as unknown[] | undefined) ?? []) {
    const variant = text(value, "An accepted variant", GLOSSARY_DETAIL_LIMITS.variantChars).replace(/\s*\n\s*/g, " ");
    if (variant.includes("|")) throw new GlossaryDetailsError("An accepted variant cannot contain the | character.");
    if (variant && variant !== canonical && !variants.includes(variant)) variants.push(variant);
  }
  if (variants.length > GLOSSARY_DETAIL_LIMITS.variants) {
    throw new GlossaryDetailsError(`A term holds at most ${GLOSSARY_DETAIL_LIMITS.variants} accepted variants.`);
  }
  if (raw.labelOnly !== undefined && raw.labelOnly !== null && typeof raw.labelOnly !== "boolean") {
    throw new GlossaryDetailsError("Label only must be true or false.");
  }
  if (raw.matchCase !== undefined && raw.matchCase !== null && !MATCH_CASE_OPTIONS.includes(raw.matchCase as MatchCase)) {
    throw new GlossaryDetailsError("Letter case must be auto, exact or any.");
  }
  return {
    variants,
    usageNote: text(raw.usageNote, "The usage note", GLOSSARY_DETAIL_LIMITS.usageNoteChars),
    reference: text(raw.reference, "The source", GLOSSARY_DETAIL_LIMITS.referenceChars),
    labelOnly: raw.labelOnly === true,
    matchCase: matchCaseOf(raw.matchCase),
  };
}

export function hasGlossaryDetails(details: GlossaryDetails | null | undefined): details is GlossaryDetails {
  return Boolean(details && (details.variants.length > 0 || details.usageNote || details.reference || details.labelOnly || details.matchCase !== "auto"));
}

export function sameGlossaryDetails(a: GlossaryDetails | null | undefined, b: GlossaryDetails | null | undefined): boolean {
  const left = a ?? EMPTY_GLOSSARY_DETAILS;
  const right = b ?? EMPTY_GLOSSARY_DETAILS;
  return left.usageNote === right.usageNote
    && left.reference === right.reference
    && left.labelOnly === right.labelOnly
    && left.matchCase === right.matchCase
    && left.variants.length === right.variants.length
    && left.variants.every((variant, index) => variant === right.variants[index]);
}

export function glossaryDetailsOfRow(row: { variants?: unknown; usage_note?: string | null; reference?: string | null; label_only?: boolean | null; match_case?: string | null } | null | undefined): GlossaryDetails {
  const variants = Array.isArray(row?.variants)
    ? row.variants.filter((value): value is string => typeof value === "string" && value.trim().length > 0).map((value) => value.trim())
    : [];
  return {
    variants,
    usageNote: typeof row?.usage_note === "string" ? row.usage_note.trim() : "",
    reference: typeof row?.reference === "string" ? row.reference.trim() : "",
    labelOnly: row?.label_only === true,
    matchCase: matchCaseOf(row?.match_case),
  };
}

export function glossaryDetailsOfSnapshot(snapshot: { glossary?: GlossaryDetailsInput | null } | null | undefined): GlossaryDetails {
  const stored = snapshot?.glossary;
  if (!stored) return { ...EMPTY_GLOSSARY_DETAILS, variants: [] };
  return {
    variants: Array.isArray(stored.variants) ? stored.variants.filter((value): value is string => typeof value === "string" && value.trim().length > 0) : [],
    usageNote: typeof stored.usageNote === "string" ? stored.usageNote : "",
    reference: typeof stored.reference === "string" ? stored.reference : "",
    labelOnly: stored.labelOnly === true,
    matchCase: matchCaseOf(stored.matchCase),
  };
}

export function glossaryDetailsForSnapshot(details: GlossaryDetails | null | undefined): { glossary?: GlossaryDetails } {
  return hasGlossaryDetails(details) ? { glossary: { variants: [...details.variants], usageNote: details.usageNote, reference: details.reference, labelOnly: details.labelOnly, matchCase: details.matchCase } } : {};
}
