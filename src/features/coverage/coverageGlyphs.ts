export const COVERAGE_GLYPHS = {
  emptySlot: "qlementine-icons:empty-slot-16",
  quotes: "ph:quotes-fill",
  warningCircle: "ph:warning-circle-fill",
  sealCheck: "ph:seal-check-fill",
} as const;

export type CoverageGlyphKey = keyof typeof COVERAGE_GLYPHS;

export const GLYPH_SIZE = 15;
