// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { createEmptyArticle } from "@/data/schema/defaults.generated";
import type { DosageRoute, DurationRoute, PlateauDosing, SubstanceArticle } from "@/schema";
import { collectCitationIdsFromPublicRenderOrder } from "../../../../../lib/citations/citationPlacement.mjs";
import { DosageDurationSection } from "./DosageDurationSection";
import {
  dosedRoute,
  hollowDosageRoute,
  hollowDurationRoute,
  timedRoute,
} from "./DosageDurationSection.testHarness";

const REFERENCE_IDS = [
  "s",
  "p",
  "shown",
  "hidden-bio",
  "bio",
  "bio-note",
  "hidden-half",
  "half",
  "half-note",
  "dose",
  "second-dose",
  "plateau-effects",
  "plateau-notes",
  "hidden-tier",
  "tier",
  "sigma",
  "host",
  "duration",
];

function plateauTier(
  min: number | null,
  max: number | null,
  effects: string,
): PlateauDosing["first_plateau"] {
  return { min, max, unit: "mg", effects };
}

function plateauDosing(overrides: Partial<PlateauDosing>): PlateauDosing {
  return {
    first_plateau: plateauTier(null, null, ""),
    second_plateau: plateauTier(null, null, ""),
    third_plateau: plateauTier(null, null, ""),
    fourth_plateau: plateauTier(null, null, ""),
    fifth_plateau: null,
    notes: null,
    ...overrides,
  };
}

function citedArticle(
  dosageRoutes: DosageRoute[],
  durationRoutes: DurationRoute[],
  plateau: PlateauDosing | null = null,
): SubstanceArticle {
  const empty = createEmptyArticle();
  return {
    ...empty,
    title: "Dosage Citation Order Test",
    summary: "Summary claim [cite:s].",
    dosage: { routes: dosageRoutes, plateau_dosing: plateau },
    duration: { routes: durationRoutes },
    pharmacology: { ...empty.pharmacology, pharmacodynamics: "Mechanism [cite:p]." },
    references: REFERENCE_IDS.map((id) => ({
      id,
      type: "webpage",
      title: `Source ${id}`,
      authors: [],
      url: `https://example.org/${id}`,
      sourceType: "unknown",
      quality: "fallback",
    })),
  };
}

function readRenderedCitations(article: SubstanceArticle) {
  const { container } = render(<DosageDurationSection article={article} />);
  // Inactive routes and closed notes remain in reading order so backlinks
  // can resolve the precise marker before opening its ancestors.
  const labels = new Map<string, string>();
  for (const link of container.querySelectorAll<HTMLAnchorElement>("a[data-reference-id]")) {
    labels.set(link.dataset.referenceId ?? "", link.textContent ?? "");
  }
  return { order: [...labels.keys()], labels: [...labels.values()] };
}

function expectNumberedInReadingOrder(article: SubstanceArticle, expected: string[]) {
  const { order, labels } = readRenderedCitations(article);
  expect(order).toEqual(expected);
  expect(labels).toEqual(expected.map((_, index) => String(index + 2)));
  expect(collectCitationIdsFromPublicRenderOrder(article)).toEqual(["s", ...expected, "p"]);
}

describe("published dosage citation numbering", () => {
  it("opens cited plateau effects with their label and preserves them on return", async () => {
    const user = userEvent.setup();
    const article = citedArticle(
      [dosedRoute("Oral"), dosedRoute("Insufflated")],
      [],
      plateauDosing({ first_plateau: plateauTier(1, 2, "Detail [cite:plateau-effects].") }),
    );
    const { container } = render(<DosageDurationSection article={article} />);
    const marks = container.querySelectorAll<HTMLAnchorElement>('[data-reference-id="plateau-effects"]');
    expect(marks).toHaveLength(2);
    expect(marks[0]).not.toBeVisible();
    await user.click(screen.getByRole("tab", { name: "Plateau" }));
    const expand = screen.getByRole("button", { name: "Expand Plateau 1 effects" });
    expect(expand).toHaveTextContent("Plateau 1");
    await user.click(expand);
    expect(expand).toHaveFocus();
    expect(marks[0]).toBeVisible();
    expect(marks[1]).not.toBeVisible();
    expect(document.getElementById(expand.getAttribute("aria-controls") ?? "")).toContainElement(marks[0]);
    await user.click(screen.getByRole("tab", { name: "Insufflated route" }));
    expect(screen.getByRole("tab", { name: "Traditional" })).toHaveAttribute("aria-selected", "true");
    expect(marks[0]).not.toBeVisible();
    await user.click(screen.getByRole("tab", { name: "Oral route" }));
    expect(screen.getByRole("tab", { name: "Plateau" })).toHaveAttribute("aria-selected", "true");
    expect(marks[0]).toBeVisible();
    expect(expand).toHaveAttribute("aria-expanded", "true");
  });

  it("numbers detail notes only when their parent field renders", () => {
    expectNumberedInReadingOrder(
      citedArticle(
        [
          dosedRoute("Oral", {
            bioavailability_notes: "Hidden [cite:hidden-bio].",
            notes: "Shown [cite:shown].",
          }),
          dosedRoute("Insufflated", {
            bioavailability: "About half [cite:bio]",
            bioavailability_notes: "Collapsed [cite:bio-note].",
          }),
        ],
        [
          timedRoute("Oral", { half_life_notes: "Hidden [cite:hidden-half]." }),
          timedRoute("Insufflated", {
            half_life: "Two hours [cite:half]",
            half_life_notes: "Collapsed [cite:half-note].",
          }),
        ],
      ),
      ["shown", "bio", "bio-note", "half", "half-note"],
    );
  });

  it("numbers plateau evidence inside the dosage panel, before its duration sibling", () => {
    expectNumberedInReadingOrder(
      citedArticle(
        [
          dosedRoute("Oral", { notes: "Dose [cite:dose]." }),
          dosedRoute("Insufflated", { reference_ids: ["second-dose"] }),
        ],
        [timedRoute("Oral", { half_life: "Six hours [cite:half]" })],
        plateauDosing({
          first_plateau: plateauTier(1, 2, "Mild [cite:plateau-effects]."),
          notes: "Plateau note [cite:plateau-notes].",
        }),
      ),
      ["dose", "plateau-effects", "plateau-notes", "half", "second-dose"],
    );
  });

  it("skips plateau tiers the tiers table hides and keeps the boundless Sigma tier", () => {
    expectNumberedInReadingOrder(
      citedArticle(
        [dosedRoute("Oral", { reference_ids: ["shown"] })],
        [],
        plateauDosing({
          first_plateau: plateauTier(null, null, "Hidden [cite:hidden-tier]."),
          second_plateau: plateauTier(4, null, "Shown [cite:tier]."),
          fifth_plateau: plateauTier(null, null, "Sigma [cite:sigma]."),
        }),
      ),
      ["shown", "tier", "sigma"],
    );
  });

  it("numbers plateau evidence through a blank host route", () => {
    expectNumberedInReadingOrder(
      citedArticle(
        [hollowDosageRoute("Oral", { reference_ids: ["host"] })],
        [timedRoute("Oral", { reference_ids: ["duration"] })],
        plateauDosing({ notes: "Plateau note [cite:plateau-notes]." }),
      ),
      ["host", "plateau-notes", "duration"],
    );
  });

  it("does not number plateau evidence when no dosage panel can host it", () => {
    expectNumberedInReadingOrder(
      citedArticle(
        [],
        [timedRoute("Oral", { reference_ids: ["duration"] }), hollowDurationRoute("Rectal")],
        plateauDosing({
          first_plateau: plateauTier(1, 2, "Unhosted [cite:plateau-effects]."),
          notes: "Unhosted [cite:plateau-notes].",
        }),
      ),
      ["duration"],
    );
  });
});
