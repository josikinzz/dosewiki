import { describe, expect, it } from "vitest";
import {
  packGlossary,
  projectGlossary,
  renderingVersion,
  unpackGlossary,
} from "./languageGlossary";

const READER_FIELDS = [
  "example",
  "gloss",
  "kind",
  "provenance",
  "reference",
  "status",
  "target",
  "term",
  "usageNote",
  "variants",
  "version",
];

describe("public language glossary", () => {
  it("includes missing translations and exposes only reader fields", () => {
    const rows = [
      {
        locale: "ar",
        term: "Calm",
        kind: "effect-name",
        target: "هدوء",
        status: "draft" as const,
        updated_at: 42,
        reviewed_by: "private@example.com",
        variants: ["سكينة"],
        usage_note: "draft note",
        reference: "draft source",
        label_only: true,
      },
      {
        locale: "ar",
        term: "Euphoria",
        kind: "effect-name",
        target: "نشوة",
        status: "approved" as const,
        provenance: "human_review" as const,
        updated_at: 43,
        reviewed_by: "private@example.com",
        variants: ["انتشاء"],
        usage_note: "  ملاحظة  ",
        reference: "  Official notice, https://example.org/notice  ",
        label_only: true,
      },
      {
        locale: "ar",
        term: "Focus",
        kind: "effect-name",
        target: "تركيز",
        status: "approved" as const,
        provenance: "human_review" as const,
        updated_at: 44,
        usage_note: "",
        reference: "   ",
      },
    ];
    const entries = projectGlossary(
      [
        { term: "Calm", kind: "effect-name", gloss: "A calm feeling" },
        { term: "Energy", kind: "effect-name", gloss: "Feeling energetic" },
      ],
      rows,
    );
    for (const entry of entries)
      expect(Object.keys(entry).sort()).toEqual(READER_FIELDS);
    expect(entries[0]).toMatchObject({
      term: "Calm",
      target: "هدوء",
      status: "draft",
      variants: [],
      usageNote: null,
      reference: null,
    });
    expect(entries[0]).not.toHaveProperty("reviewed_by");
    expect(entries[1]).toMatchObject({
      term: "Energy",
      target: null,
      status: "missing",
      provenance: "missing",
      example: null,
      variants: [],
      usageNote: null,
      reference: null,
    });
    expect(entries[2]).toMatchObject({
      term: "Euphoria",
      target: "نشوة",
      status: "approved",
      variants: ["انتشاء"],
      usageNote: "ملاحظة",
      reference: "Official notice, https://example.org/notice",
    });
    expect(entries[3]).toMatchObject({
      term: "Focus",
      status: "approved",
      usageNote: null,
      reference: null,
    });
    expect(JSON.stringify(entries)).not.toContain("private");
    expect(JSON.stringify(entries)).not.toContain("draft source");
    expect(JSON.stringify(entries)).not.toContain("draft note");
    const packed = packGlossary(entries);
    expect(JSON.stringify(packed)).not.toContain("private");
    expect(unpackGlossary(packed)).toEqual(entries);
  });

  it("keeps the feedback version when the page ships packed entries", () => {
    const row = {
      term: "Tolerance",
      kind: "register",
      target: "толерантность",
      status: "approved" as const,
      provenance: "human_review" as const,
      updated_at: 1764000000000,
      review_revision: 3,
    };
    const [entry] = projectGlossary([], [row]);
    const [missing] = projectGlossary([{ term: "Set", kind: "route", gloss: "" }], []);
    const custom = { ...entry, term: "Custom", version: "opaque" };
    const unpacked = unpackGlossary(packGlossary([entry, missing, custom]));
    expect(unpacked[0].version).toBe(renderingVersion(row));
    expect(unpacked).toEqual([entry, missing, custom]);
  });
});
