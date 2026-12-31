import type { MatchCase } from "./glossary-use.mjs";

export type TermMatchOptions = { matchCase?: MatchCase | string | null; labelOnly?: boolean; kind?: string };

export const MATCH_CASE_MODES: readonly MatchCase[];

export function termIsExactCase(term: string, matchCase?: MatchCase | string | null): boolean;

export const REAGENT_NAMES: readonly string[];
export function kindMatching(kind: string | null | undefined): "reagent" | "";

export function kindScope(kind: string | null | undefined): "any" | "article-effect" | "replication";

export function proseOf(text: string): string;

export function termMatcher(term: string, options?: TermMatchOptions): RegExp;

export function termSpans(text: string, term: string, options?: TermMatchOptions): Array<[number, number]>;

export function findTerm(text: string, term: string, options?: TermMatchOptions): { index: number; text: string } | null;

export function mentionsTerm(text: string, term: string, options?: TermMatchOptions): boolean;

export function termFragments(term: string): string[];

export function termFinder(terms: readonly string[]): (text: string) => string[];
export function termFinder<T>(items: readonly T[], termOf: (item: T) => string, optionsOf?: (item: T) => TermMatchOptions | undefined): (text: string) => T[];
export const SOCIAL_TOKEN: RegExp;
