export type MatchCase = "auto" | "exact" | "any";

export type GlossaryUse = { variants?: readonly string[]; labelOnly?: boolean; note?: string; matchCase?: MatchCase };

export type GlossaryUses = Readonly<Record<string, GlossaryUse>>;

export function acceptedRenderings(target: string | null | undefined, use?: Pick<GlossaryUse, "variants"> | null): string[];

export function carriesRendering(
  text: string,
  target: string | null | undefined,
  use?: Pick<GlossaryUse, "variants" | "matchCase"> | null,
  options?: { foldCase?: boolean; locale?: string | null },
): boolean;

export function inflectsRenderings(locale: string | null | undefined): boolean;

export function isExactTerm(source: string, term: string): boolean;

export function matchCaseOf(value: unknown): MatchCase;

export function termApplies(source: string, term: string, use?: Pick<GlossaryUse, "labelOnly" | "matchCase"> | null, kind?: string | null): boolean;

export function glossaryMatcher(
  glossary: Readonly<Record<string, string>> | null | undefined,
  uses?: GlossaryUses | null,
  kinds?: Readonly<Record<string, string>> | null,
): (source: string) => string[];

export function glossaryUseOf(row: { variants?: unknown; usage_note?: string | null; label_only?: boolean | null; match_case?: string | null } | null | undefined): GlossaryUse | undefined;

export function glossaryUses(rows: readonly { term: string; variants?: unknown; usage_note?: string | null; label_only?: boolean | null; match_case?: string | null }[]): Record<string, GlossaryUse>;

export function glossaryUsesDigestInput(uses: GlossaryUses | null | undefined): string;
