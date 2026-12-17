import type { PageContext, WorkUnit } from "./engine.mjs";

export type Segment = {
  slug: string;
  path: string;
  pointer: (string | number)[];
  group: string;
  markup: boolean;
  contextClass: "safety" | "prose";
  hash: string;
  words: number;
  source: string;
  span?: { index: number; start: number; end: number; kind: "text" | "attr" };
};

export type SegmentDataset<Item = Record<string, unknown>> = {
  items: Item[];
  dataset?: string;
  generatedAt?: string;
};

/**
 * A segment that rendered its English source on a localized page: never
 * translated, or its markup body failed reconciliation. `source` is the
 * English text; for a markup span it is the raw span, not a whole field.
 */
export type FallbackSegment = {
  slug: string;
  path: string;
  pointer: (string | number)[];
  source: string;
  markup?: true;
};

export function segmentHash(text: string): string;
export function isTranslatableValue(value: unknown): boolean;
export function extractSegments(dataset: SegmentDataset, corpus?: unknown): { segments: Segment[]; counts: Record<string, unknown> };
export function sectionLabel(group: string): string;
export function buildWorkUnits(
  segments: readonly Segment[],
  options?: { pageOf?: (segment: Segment) => Pick<PageContext, "kind" | "title"> | null | undefined },
): WorkUnit[];
export function assembleLocaleDataset<Item>(
  dataset: SegmentDataset<Item>,
  segments: readonly Segment[],
  translationsByHash: Map<string, string>,
  options?: { locale?: string; corpus?: unknown; parse?: unknown },
): { dataset: SegmentDataset<Item> & { locale?: string }; applied: number; missing: number; fallback: FallbackSegment[] };
