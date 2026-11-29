import type { ConfirmRequest } from "@/features/dev/components";

import { count, parseGlossaryCsv, STATE_WORD } from "./glossaryModel";

export type GlossaryImportRead = { name: string; csv: string; terms: string[]; details: string[] } | { error: string };

const DETAIL_NAMES: Readonly<Record<string, string>> = { variants: "accepted variants", usageNote: "usage notes", reference: "sources", labelOnly: "label only", matchCase: "letter case" };

export async function readGlossaryImport(file: File): Promise<GlossaryImportRead> {
  try {
    const csv = await file.text();
    const rows = parseGlossaryCsv(csv);
    const present = new Set(rows.flatMap((entry) => Object.keys(entry.details ?? {})));
    return { name: file.name, csv, terms: rows.map((entry) => entry.term), details: Object.keys(DETAIL_NAMES).filter((key) => present.has(key)).map((key) => DETAIL_NAMES[key]) };
  } catch (error) {
    return { error: error instanceof Error ? error.message : `${file.name} could not be read as a glossary CSV.` };
  }
}

function listed(parts: readonly string[]): string {
  return parts.length < 2 ? parts.join("") : `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}`;
}

export function importConfirmation(read: { name: string; terms: string[]; details?: string[] }, locale: string, onConfirm: () => void): ConfirmRequest {
  const details = read.details ?? [];
  return {
    title: `Rewrite ${count(read.terms.length, "term")} in ${locale} from ${read.name}?`,
    description: `Every listed term takes the rendering in the file and becomes ${STATE_WORD.draft}, whatever its status column says; each still needs an explicit approval. Terms the file does not list are untouched.${details.length ? ` The file also carries ${listed(details)}: for every listed term those columns replace the current values in the draft, and an empty cell clears that value. Term details the file has no column for stay as they are.` : " The file has no term details columns, so accepted variants, usage notes, sources, label only and letter case stay as they are."}`,
    confirmLabel: `Import ${count(read.terms.length, "row")}`,
    affected: read.terms,
    onConfirm,
  };
}
