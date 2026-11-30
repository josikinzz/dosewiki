import { msg } from "@/i18n/messages";

export const GLOSSARY_USAGE_COVERAGE = msg("Canonical index and replication filter labels, plus headings, dosage and duration fields, and English text in public substance, effect, and published library articles. Counts are source locations, not pages or repeated mentions. Artist badges and other site content are not searched.");

const GLOSSARY_USAGE_KIND = /^[a-z][a-z:-]{0,47}$/;

export function glossaryUsageKind(kind: string | null | undefined): string | null {
  return kind && GLOSSARY_USAGE_KIND.test(kind) ? kind : null;
}

export type GlossaryUsageNode = {
  id: string;
  href: string;
  title: string;
  context: string;
  kind: "label" | "content";
};

export type GlossaryUsageResponse = {
  term: string;
  nodes: GlossaryUsageNode[];
  totalSourceNodes: number;
  nextOffset: number | null;
  coverage: string;
};

export type GlossaryUsageMap = Record<string, GlossaryUsageResponse>;
