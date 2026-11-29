import { describe, expect, it } from "vitest";
import { changesNumbers, checkProposal, sanitizeProposal, suggestionLengthLimit } from "./suggestionRules";

const DOSE = "A common oral dose is 100 to 150 mg, and effects last 6 to 8 hours.";
const MACHINE = "常见口服剂量为 100 至 150 毫克，效果持续 6 至 8 小时。";
const base = { locale: "zh-Hans", source: DOSE, current: MACHINE, note: null, markup: false, safety: true };

describe("numbers in dosage, interaction and legality paragraphs", () => {
  it("refuses a suggestion that drops a number from the English", () => {
    expect(() => checkProposal({ ...base, proposal: "常见口服剂量为 100 毫克，效果持续 6 至 8 小时。" })).toThrow(expect.objectContaining({ code: "SUGGESTION_FAILS_CHECKS" }));
  });

  it("requires a note to change a unit, and flags the change for the translator", () => {
    const wrongUnit = "常见口服剂量为 100 至 150 微克，效果持续 6 至 8 小时。";
    const fixed = { ...base, current: wrongUnit, proposal: MACHINE };
    expect(() => checkProposal(fixed)).toThrow(expect.objectContaining({ code: "SUGGESTION_NOTE_REQUIRED" }));
    const checked = checkProposal({ ...fixed, note: "The English says mg, not micrograms." });
    expect(checked.flags).toMatchObject({ safety: true, numbersChanged: true });
    expect(checked.note).toBe("The English says mg, not micrograms.");
  });

  it("requires a note to correct a wrong number in the current wording", () => {
    const wrongNumber = "常见口服剂量为 100 至 15 毫克，效果持续 6 至 8 小时。";
    expect(changesNumbers(wrongNumber, MACHINE)).toBe(true);
    expect(() => checkProposal({ ...base, current: wrongNumber, proposal: MACHINE })).toThrow(expect.objectContaining({ code: "SUGGESTION_NOTE_REQUIRED" }));
  });

  it("accepts a wording change that keeps every number and unit, without a note", () => {
    const checked = checkProposal({ ...base, proposal: "口服常用剂量是 100 至 150 毫克，作用可持续 6 至 8 小时。" });
    expect(checked.flags).toMatchObject({ numbersChanged: false });
  });

  it("flags but does not require a note outside the safety sections", () => {
    const checked = checkProposal({ ...base, safety: false, current: "常见口服剂量为 100 至 150 微克，效果持续 6 至 8 小时。", proposal: MACHINE });
    expect(checked.flags).toMatchObject({ safety: false, numbersChanged: true });
  });
});

describe("links, markup and length", () => {
  const LINKED = "See [serotonin syndrome](/effects/serotonin-syndrome) before combining.";
  const linked = { ...base, safety: true, source: LINKED, current: "合用前请先了解[血清素综合征](/effects/serotonin-syndrome)。" };

  it("refuses a suggestion that changes a link target", () => {
    expect(() => checkProposal({ ...linked, proposal: "合用前请先了解[血清素综合征](https://example.com/)。" })).toThrow(expect.objectContaining({ code: "SUGGESTION_FAILS_CHECKS" }));
  });

  it("strips markup the paragraph does not use and keeps what the English has", () => {
    const { text, stripped } = sanitizeProposal(LINKED, "合用前<script>x</script>请先了解[b]重要[/b][血清素综合征](/effects/serotonin-syndrome)。<img src=x onerror=y>");
    expect(text).toBe("合用前x请先了解重要[血清素综合征](/effects/serotonin-syndrome)。");
    expect(stripped).toEqual(expect.arrayContaining(["<script>", "</script>", "[b]", "[/b]"]));
  });

  it("keeps a Latin link label the paragraph links with", () => {
    const source = "Compare with [LSD](/lsd) and [psilocybin mushrooms](/psilocybin-mushrooms).";
    expect(sanitizeProposal(source, "可与 [LSD](/lsd) 和 [psilocybin mushrooms](/psilocybin-mushrooms) 比较。").text).toBe("可与 [LSD](/lsd) 和 [psilocybin mushrooms](/psilocybin-mushrooms) 比较。");
  });

  it("bounds the length relative to the English", () => {
    expect(suggestionLengthLimit("abc")).toBe(86);
    expect(() => checkProposal({ ...linked, proposal: `${linked.current}${"很".repeat(suggestionLengthLimit(LINKED))}` })).toThrow(expect.objectContaining({ code: "SUGGESTION_TOO_LONG" }));
  });
});
