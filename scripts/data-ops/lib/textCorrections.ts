export type TextReplacement = { from: string; to: string; count: number };
export type TextCorrection = { store: "copy" | "about" | "article"; key: string; replacements: TextReplacement[] };

const STORES = new Set(["copy", "about", "article"]);

export function parseCorrectionPlan(value: unknown): TextCorrection[] {
  if (!Array.isArray(value) || value.length === 0) throw new Error("The correction plan must be a non-empty array.");
  const seen = new Set<string>();
  return value.map((entry, index) => {
    const { store, key, replacements } = (entry ?? {}) as TextCorrection;
    if (!STORES.has(store) || typeof key !== "string" || !key) throw new Error(`Correction ${index + 1} needs a known store and a key.`);
    if (seen.has(`${store} ${key}`)) throw new Error(`${store} ${key} appears twice in the plan.`);
    seen.add(`${store} ${key}`);
    if (!Array.isArray(replacements) || replacements.length === 0) throw new Error(`${store} ${key} has no replacements.`);
    for (const { from, to, count } of replacements) {
      if (typeof from !== "string" || !from || typeof to !== "string" || from === to || !Number.isSafeInteger(count) || count < 1) {
        throw new Error(`${store} ${key} has an invalid replacement.`);
      }
    }
    return { store, key, replacements };
  });
}

export function applyReplacements(label: string, text: string, replacements: readonly TextReplacement[]): string {
  return replacements.reduce((current, { from, to, count }) => {
    const parts = current.split(from);
    if (parts.length - 1 !== count) throw new Error(`${label}: expected ${count} match(es), found ${parts.length - 1}: ${JSON.stringify(from.slice(0, 80))}`);
    return parts.join(to);
  }, text);
}
