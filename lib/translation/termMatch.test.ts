import { describe, expect, it } from "vitest";

import { glossaryMatcher, termApplies } from "../../scripts/translation/glossary-use.mjs";
import { buildBatchPrompt, resolveLocale } from "../../scripts/translation/locales.mjs";
import { findTerm, mentionsTerm, REAGENT_NAMES, termFinder, termIsExactCase } from "../../scripts/translation/term-match.mjs";
import { REAGENT_LABELS } from "../../src/lib/reagentTesting";
import { validateSegment } from "../../scripts/translation/validate.mjs";
import { mentionedTerms } from "./glossaryConflicts";
import { createSegmentStamper } from "./segmentStamp";

const zh = resolveLocale("zh-Hans");

const glossary = {
  IV: "静注",
  IM: "肌注",
  "IV/IM": "静注/肌注",
  SEI: "SEI",
  Depression: "抑郁",
  "Respiratory depression": "呼吸抑制",
  Respiratory: "呼吸",
  Euphoria: "欣快",
  "Physical euphoria": "躯体欣快",
  psychedelic: "迷幻",
  "Visionary psychedelic art": "幻视迷幻艺术",
  Phenidate: "哌甲酯类",
  Light: "轻度",
  Drug: "药物",
  Legality: "法律地位",
};
const kinds: Record<string, string> = {
  IV: "route",
  IM: "route",
  "IV/IM": "route",
  SEI: "site-name",
  Depression: "effect-name",
  "Respiratory depression": "effect-name",
  Respiratory: "effect-subcategory",
  Euphoria: "effect-name",
  "Physical euphoria": "effect-name",
  psychedelic: "register",
  "Visionary psychedelic art": "replication",
  Phenidate: "chemical-class",
  Light: "enum:dose-tier",
  Drug: "replication",
  Legality: "section-heading",
};
const matched = glossaryMatcher(glossary, {}, kinds);

describe("non-prose tokens never mention a term", () => {
  it("skips citation markers, link targets, markup tags, URLs and placeholders", () => {
    expect(matched("Listed under the Act.[cite:url-gesetze-im-internet-de-anlage-i-html]")).toEqual([]);
    expect(matched("See the act.[cite:dailymed-federal-food-drug-and-cosmetic-act]")).toEqual([]);
    expect(matched("Restricted.[cite:legality-uk-mdr-4b]")).toEqual([]);
    expect(matched('Common with [int-link to="/psychoactive/psychedelic/depression"]opioids[/int-link].')).toEqual([]);
    expect(matched("Read the [report](https://example.org/iv/depression) first.")).toEqual([]);
    expect(matched("Mirror at https://example.org/euphoria and www.example.org/drug pages.")).toEqual([]);
    expect(matched("Use {{Depression}} as a placeholder.")).toEqual([]);
  });

  it("still finds the term in the prose around those tokens", () => {
    expect(matched("Depression is common.[cite:url-gesetze-im-internet-de]")).toEqual(["Depression"]);
    expect(matched('[int-link to="/effects/euphoria"]Euphoria[/int-link] is reported.')).toEqual(["Euphoria"]);
  });
});

describe("short all-capital abbreviations match only in capitals", () => {
  it("does not treat ordinary words as abbreviations", () => {
    expect(termIsExactCase("IM")).toBe(true);
    expect(termIsExactCase("SEI")).toBe(true);
    expect(termIsExactCase("2C-X")).toBe(false);
    expect(termIsExactCase("Depression")).toBe(false);
    expect(matched("Gesetz gegen Doping im Sport, §§ 2-3")).toEqual([]);
    expect(matched("im not sure what happened")).toEqual([]);
    expect(matched("Ma sei stato?")).toEqual([]);
  });

  it("still matches the abbreviation written in capitals", () => {
    expect(matched("Given IM in the thigh.")).toEqual(["IM"]);
    expect(matched("Scored on the SEI scale.")).toEqual(["SEI"]);
  });

  it("follows a translator's letter case choice", () => {
    expect(termApplies("im injections", "IM", { matchCase: "any" })).toBe(true);
    expect(termApplies("im injections", "IM", { matchCase: "auto" })).toBe(false);
    expect(termApplies("tripsit says", "TripSit", { matchCase: "exact" })).toBe(false);
    expect(termApplies("TripSit says", "TripSit", { matchCase: "exact" })).toBe(true);
  });
});

describe("Roman numerals are not the route IV", () => {
  it("ignores legal lists, schedules and editions", () => {
    expect(matched("List IV, Table II of Government Decree No. 681")).toEqual([]);
    expect(matched("Listed in Schedule IV of the 1971 Convention.")).toEqual([]);
    expect(matched("Group IV-P psychotropic substance")).toEqual([]);
    expect(matched("A DSM-IV review noted that almost no cases")).toEqual([]);
    expect(matched("Placed in Schedule (IV) of the Act.")).toEqual([]);
    expect(matched("| Germany | IV | Anlage III |")).toEqual([]);
    expect(matched("Schedules I, II; IV and V are unaffected.")).toEqual([]);
  });

  it("matches IV as a route of administration", () => {
    expect(matched("DPT 80 mg IV.")).toEqual(["IV"]);
    expect(matched("Documented primarily among IV users.")).toEqual(["IV"]);
    expect(matched("Associated with IV administration.")).toEqual(["IV"]);
    expect(matched("Daily 1mg/kg IV injections for six months.")).toEqual(["IV"]);
    expect(matched("The nurse started an IV and fluids.")).toEqual(["IV"]);
    expect(matched("IV")).toEqual(["IV"]);
    expect(matched("Doses by route. IV: 10 mg")).toEqual(["IV"]);
    expect(matched("| IV | 5-10 mg |")).toEqual(["IV"]);
    expect(matched("IV ketamine produces a faster onset.")).toEqual(["IV"]);
    expect(matched("When taken IV the onset is immediate.")).toEqual(["IV"]);
    expect(matched("Bioavailability: 100% (IV)")).toEqual(["IV"]);
    expect(matched("Onset: IV 30 seconds, IM 5 minutes")).toEqual(["IV", "IM"]);
    expect(matched("Dosing (IV, mg/kg)")).toEqual(["IV"]);
  });
});

describe("the longest approved term wins at a position", () => {
  it("does not report a shorter term inside a longer one", () => {
    expect(matched("Respiratory depression is the main risk.")).toEqual(["Respiratory depression"]);
    expect(matched("Marked physical euphoria.")).toEqual(["Physical euphoria"]);
    expect(matched("Sold as IV/IM solutions.")).toEqual(["IV/IM"]);
  });

  it("keeps the shorter term where it also stands alone", () => {
    expect(matched("Respiratory depression differs from depression.")).toEqual(["Depression", "Respiratory depression"]);
  });

  it("keeps a broad term when the longer one applies only to some pages", () => {
    expect(matched("Visionary psychedelic art often shows fractals.")).toEqual(["psychedelic", "Visionary psychedelic art"]);
  });
});

describe("reagent names match only where they name a reagent", () => {
  const reagent = (text: string, term: string) => mentionsTerm(text, term, { kind: "reagent-name" });

  it("matches reagent names in lists, tables and reagent paragraphs", () => {
    for (const term of ["Marquis", "Mecke", "Mandelin"]) expect(reagent("Test with Marquis, Mecke and Mandelin.", term)).toBe(true);
    expect(reagent("Marquis and Mecke reagents", "Marquis")).toBe(true);
    expect(reagent("Marquis and Mecke reagents", "Mecke")).toBe(true);
    expect(mentionsTerm("marquis and mecke", "Marquis", { kind: "reagent-name", matchCase: "any" })).toBe(true);
    expect(reagent("tested with Simon's", "Simon")).toBe(true);
    expect(reagent("Marquis: purple", "Marquis")).toBe(true);
    expect(reagent("| Marquis | purple |", "Marquis")).toBe(true);
    expect(reagent("Reagents: Marquis", "Marquis")).toBe(true);
    expect(reagent("Ehrlich's reagent test turns purple.", "Ehrlich")).toBe(true);
    expect(reagent("Hofmann", "Hofmann")).toBe(true);
  });

  it("does not match a surname in prose", () => {
    expect(reagent("Albert Hofmann first synthesized LSD", "Hofmann")).toBe(false);
    expect(reagent("Simon said", "Simon")).toBe(false);
    expect(reagent("Scott County reported overdoses.", "Scott")).toBe(false);
    expect(mentionsTerm("Albert Hofmann first synthesized LSD", "Hofmann")).toBe(true);
  });

  it("knows the same reagent names as the reagent tables", () => {
    expect([...REAGENT_NAMES]).toEqual([...REAGENT_LABELS]);
  });
});

describe("ordinary terms behave as before", () => {
  it("matches whole words in any case with inflections", () => {
    expect(matched("euphoria and EUPHORIA")).toEqual(["Euphoria"]);
    expect(matched("Most phenidates are stimulants.")).toEqual(["Phenidate"]);
    expect(matched("Users felt lightheaded.")).toEqual([]);
    expect(matched("Legality varies by country.")).toEqual(["Legality"]);
    expect(mentionsTerm("Depressions were reported.", "Depression")).toBe(true);
    expect(findTerm("Rarely, depression follows.", "Depression")).toEqual({ index: 8, text: "depression" });
  });
});

describe("prompt, stamp, validator and editor checks share the matcher", () => {
  it("hands the model only the longest term", () => {
    const prompt = buildBatchPrompt(zh, [{ id: "s1", source: "Respiratory depression[cite:x-depression-im]", contextClass: "prose" }], { glossary, kinds });
    expect(prompt).toContain("Respiratory depression -> 呼吸抑制");
    expect(prompt).not.toContain("Depression -> 抑郁");
    expect(prompt).not.toContain("IM -> 肌注");
  });

  it("stamps a segment with the terms the prompt used", () => {
    const stamper = createSegmentStamper({ locale: zh, model: "test-model", glossary, kinds, uses: {}, glosses: {} });
    expect(Object.keys(stamper.stamp("Respiratory depression is the main risk.").terms)).toEqual(["Respiratory depression"]);
    expect(stamper.matchedTerms("List IV, Table II[cite:gesetze-im-internet]")).toEqual([]);
  });

  it("does not demand a shorter term's rendering inside a longer one", () => {
    const result = validateSegment({ source: "Respiratory depression is the main risk.", target: "呼吸抑制是主要风险。", locale: zh, glossary, glossaryKinds: kinds });
    expect(result.details.glossaryMisses).toBeUndefined();
    const miss = validateSegment({ source: "Depression is common.", target: "常见情绪低落。", locale: zh, glossary, glossaryKinds: kinds });
    expect(miss.details.glossaryMisses).toEqual(["Depression"]);
  });

  it("lists the same terms for a human correction", () => {
    const index = Object.entries(glossary).map(([term, target]) => ({ term, target, kind: kinds[term] }));
    expect(mentionedTerms("Respiratory depression in Schedule IV.", index).map((entry) => entry.term)).toEqual(["Respiratory depression"]);
  });
});

describe("indexed termFinder preserves boundary, inflection, Unicode and non-prose semantics", () => {
  it("handles underscores, hyphens, short tokens, inflections, Unicode, metacharacters, label-only and overlaps in input order", () => {
    const items = [
      { term: "foo" },
      { term: "foo_bar" },
      { term: "2C-B" },
      { term: "E" },
      { term: "TripSit", matchCase: "exact" as const },
      { term: "action" },
      { term: "try" },
      { term: "run" },
      { term: "α-PVP" },
      { term: "naïve" },
      { term: "a+b" },
      { term: "Depression", kind: "effect-name" },
      { term: "Respiratory depression", kind: "effect-name" },
      { term: "Light", labelOnly: true, kind: "enum:dose-tier" },
    ];
    const find = termFinder(items, (item) => item.term, (item) => ({
      labelOnly: item.labelOnly,
      matchCase: item.matchCase,
      kind: item.kind,
    }));
    const terms = (text: string) => find(text).map((item) => item.term);

    expect(terms("x_foo _foo foo_ foo_bar")).toEqual(["foo_bar"]);
    expect(terms("foo and 2C-B and E and e and tripsit and TripSits")).toEqual(["foo", "2C-B", "E", "TripSit"]);
    expect(terms("They acted, tried, and kept running with naïve a+b dosing (and α-PVP).")).toEqual([
      "action",
      "try",
      "run",
      "naïve",
      "a+b",
    ]);
    expect(terms("xα-PVP")).toEqual(["α-PVP"]);
    expect(terms("Respiratory depression differs from depression.")).toEqual(["Depression", "Respiratory depression"]);
    expect(terms("  light  ")).toEqual(["Light"]);
    expect(terms("Light dose")).toEqual([]);
  });

  it("skips markdown links, inline code spans and overlapping non-prose syntax without hiding surrounding prose", () => {
    expect(matched("See [notes](https://example.org/wiki/(Depression)) and `Depression` plus `Euphoria`.")).toEqual([]);
    expect(matched("https://example.org/<b>Depression</b> and `[tag]Euphoria` remain visible.")).toEqual(["Depression", "Euphoria"]);
    expect(matched("10.1000/xyz<br>Depression and user@euphoria.org /effects/depression.")).toEqual(["Depression"]);
  });
});
