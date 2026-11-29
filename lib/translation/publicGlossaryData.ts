import "server-only";

import chemicalIndexManual from "../../data/substances/chemicalIndexManual.json";
import { publicDataCache } from "../data/publicData.cache";
import { getPostgresClient } from "../postgres/runtime/backend";
import { PUBLIC_GLOSSARY_RENDERING_SELECT, publicGlossaryRendering } from "./publicGlossaryRendering";

export type PublicGlossaryDataEntry = {
  locale: string;
  term: string;
  kind: string;
  rendering: string;
  variants: string[];
  aliases: string[];
  provenance: "human_review" | "legacy_unverified";
  updated_at: string;
};

const englishAliases = (() => {
  const byTerm = new Map<string, Set<string>>();
  const link = (from: string, to: string) => {
    const key = from.trim().toLowerCase();
    if (!key || from.trim() === to.trim()) return;
    let set = byTerm.get(key);
    if (!set) {
      set = new Set();
      byTerm.set(key, set);
    }
    set.add(to.trim());
  };
  for (const chemicalClass of chemicalIndexManual.classes) {
    for (const alias of chemicalClass.aliases) {
      link(chemicalClass.label, alias);
      link(alias, chemicalClass.label);
    }
  }
  return byTerm;
})();

export function glossaryAliasesFor(term: string): string[] {
  return [...(englishAliases.get(term.trim().toLowerCase()) ?? [])].sort((a, b) => a.localeCompare(b));
}

export function projectPublicGlossaryData(rows: readonly Record<string, unknown>[]): PublicGlossaryDataEntry[] {
  return rows.flatMap((row) => {
    const rendering = publicGlossaryRendering(row);
    if (rendering.status !== "approved" || !rendering.target.trim()) return [];
    return [{
      locale: String(row.locale),
      term: rendering.term,
      kind: rendering.kind,
      rendering: rendering.target,
      variants: [...(rendering.variants ?? [])],
      aliases: glossaryAliasesFor(rendering.term),
      provenance: rendering.provenance === "human_review" ? "human_review" : "legacy_unverified",
      updated_at: new Date(rendering.updated_at).toISOString(),
    }];
  });
}

export const readPublicGlossaryData = publicDataCache(
  async (): Promise<PublicGlossaryDataEntry[]> => {
    const rows = await getPostgresClient().sql<Record<string, unknown>>(
      `${PUBLIC_GLOSSARY_RENDERING_SELECT} WHERE g."status" = 'approved' ORDER BY g."locale", g."term"`,
      [],
    );
    return projectPublicGlossaryData(rows);
  },
  ["public-glossary-open-data-v1"],
  { revalidate: 300 },
);

export async function readPublicGlossaryDataForLocale(locale: string): Promise<PublicGlossaryDataEntry[]> {
  return (await readPublicGlossaryData()).filter((entry) => entry.locale === locale);
}
