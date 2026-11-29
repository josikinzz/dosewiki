export type GlossaryUse = { variants?: readonly string[]; labelOnly?: boolean; note?: string };

export type GlossaryUses = Readonly<Record<string, GlossaryUse>>;

export function acceptedRenderings(target: string | null | undefined, use?: Pick<GlossaryUse, "variants"> | null): string[];

export function carriesRendering(
  text: string,
  target: string | null | undefined,
  use?: Pick<GlossaryUse, "variants"> | null,
  options?: { foldCase?: boolean },
): boolean;

export function isExactTerm(source: string, term: string): boolean;

export function termApplies(source: string, term: string, use?: Pick<GlossaryUse, "labelOnly"> | null): boolean;

export function glossaryMatcher(
  glossary: Readonly<Record<string, string>> | null | undefined,
  uses?: GlossaryUses | null,
): (source: string) => string[];

export function glossaryUseOf(row: { variants?: unknown; usage_note?: string | null; label_only?: boolean | null } | null | undefined): GlossaryUse | undefined;

export function glossaryUses(rows: readonly { term: string; variants?: unknown; usage_note?: string | null; label_only?: boolean | null }[]): Record<string, GlossaryUse>;

export function glossaryUsesDigestInput(uses: GlossaryUses | null | undefined): string;
