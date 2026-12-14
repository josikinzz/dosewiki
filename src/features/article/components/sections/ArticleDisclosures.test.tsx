// @vitest-environment jsdom
import { useState } from "react";
import { useBalancedMasonryColumns } from "@/hooks/useBalancedMasonryColumns";
import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { JournalLogMenu } from "../../journal/JournalLogMenu.client";
import { HistoryCultureSectionView } from "./HistoryCultureSectionView.client";
import {
  InteractionsSectionView,
  type InteractionGroup,
} from "./InteractionsSectionView.client";
import { ToxicitySubsectionView } from "./harm-potential/ToxicitySubsectionView.client";
import { CategoryEffects } from "./subjectiveEffectsShared";
import { EffectNoteClamp } from "./EffectNoteClamp.client";

const group: InteractionGroup = {
  key: "dangerous",
  label: "Dangerous",
  icon: "lucide:skull",
  borderClass: "theme-interaction-danger",
  bgClass: "",
  iconClass: "",
  priority: "Highest risk",
  badgeClass: "",
  definition: "Definition",
  rows: [
    {
      raw: "Alcohol",
      substance: "Alcohol",
      substanceSlug: "alcohol",
      rationale: "Alcohol rationale",
      hasPublicRoute: true,
    },
    {
      raw: "GHB/GBL",
      substance: "GHB/GBL",
      substanceSlug: "ghb-gbl",
      rationale: "GHB/GBL rationale",
      hasPublicRoute: false,
    },
    {
      raw: "Caffeine",
      substance: "Caffeine",
      substanceSlug: "caffeine",
      rationale: null,
      hasPublicRoute: true,
    },
    {
      raw: "Other",
      substance: "Other",
      substanceSlug: "other",
      rationale: null,
      hasPublicRoute: false,
    },
  ],
};

function controlledPanel(trigger: HTMLElement) {
  const id = trigger.getAttribute("aria-controls");
  const panel = id && document.getElementById(id);
  if (!panel) throw new Error("Disclosure has no controlled panel");
  return panel;
}

function Effects({ onSelect }: { onSelect: (name: string) => void }) {
  const [expanded, setExpanded] = useState<string | null>(null);
  return (
    <>
      {["First", "Second"].map((label) => (
        <CategoryEffects
          key={label}
          category={{
            general: {
              note: "",
              effects: [
                { name: "Sedation", description: `(${label}) - Detail` },
              ],
            },
          }}
          expandedEffect={expanded}
          onToggleEffect={(name) =>
            setExpanded(expanded === name ? null : name)
          }
          onSelectEffect={onSelect}
        />
      ))}
    </>
  );
}

function EffectColumns({ limit = 2 }: { limit?: number }) {
  const ref = useBalancedMasonryColumns<HTMLDivElement>();
  return (
    <div
      ref={ref}
      style={{ "--masonry-max-columns": limit } as React.CSSProperties}
    >
      <section>First group</section>
      <section>Second group</section>
      <section>Third group</section>
    </div>
  );
}

describe("article disclosure controls", () => {
  it("keeps effect groups in place on expansion and rebalances after resizing", () => {
    let resize: () => void = () => {};
    vi.stubGlobal(
      "ResizeObserver",
      class {
        constructor(callback: () => void) {
          resize = callback;
        }
        observe() {}
        disconnect() {}
      },
    );
    vi.stubGlobal("requestAnimationFrame", (callback: () => void) => {
      callback();
      return 1;
    });
    vi.stubGlobal("cancelAnimationFrame", () => {});
    const measure = vi.spyOn(HTMLElement.prototype, "getBoundingClientRect");
    let thirdHeight = 140;
    measure.mockImplementation(function (this: HTMLElement) {
      const height =
        this.textContent === "First group"
          ? 400
          : this.textContent === "Third group"
            ? thirdHeight
            : 140;
      return new DOMRect(0, 0, 240, height);
    });
    try {
      const { unmount } = render(<EffectColumns />);
      const second = screen.getByText("Second group");
      const third = screen.getByText("Third group");
      expect(second).toHaveAttribute("data-column-start");
      thirdHeight = 600;
      resize();
      expect(second).toHaveAttribute("data-column-start");
      expect(third).not.toHaveAttribute("data-column-start");
      Object.defineProperty(second.parentElement, "clientWidth", {
        value: 800,
      });
      resize();
      expect(second).not.toHaveAttribute("data-column-start");
      expect(third).toHaveAttribute("data-column-start");
      unmount();
    } finally {
      measure.mockRestore();
      vi.unstubAllGlobals();
    }
  });

  it.each([
    { heights: [260, 250, 250], narrowHeight: 300, columns: "3" },
    { heights: [260, 250, 70], narrowHeight: 260, columns: "2" },
    { heights: [260, 250, 250], narrowHeight: 480, columns: "2" },
  ])(
    "uses $columns columns for $heights with narrow height $narrowHeight",
    ({ heights, narrowHeight, columns }) => {
      vi.stubGlobal(
        "ResizeObserver",
        class {
          observe() {}
          disconnect() {}
        },
      );
      const measure = vi.spyOn(HTMLElement.prototype, "getBoundingClientRect");
      measure.mockImplementation(function (this: HTMLElement) {
        const index = Array.from(this.parentElement?.children ?? []).indexOf(
          this,
        );
        const height =
          this.parentElement?.dataset.masonryColumns === "3"
            ? narrowHeight
            : heights[index];
        return new DOMRect(0, 0, 240, height);
      });
      try {
        const { container, unmount } = render(<EffectColumns limit={3} />);
        expect(container.firstElementChild).toHaveAttribute(
          "data-masonry-columns",
          columns,
        );
        expect(container.querySelectorAll("[data-column-start]")).toHaveLength(
          Number(columns) - 1,
        );
        unmount();
      } finally {
        measure.mockRestore();
        vi.unstubAllGlobals();
      }
    },
  );

  it("folds only a long desktop note, after a complete sentence", async () => {
    const user = userEvent.setup();
    let resize = () => {};
    vi.stubGlobal("ResizeObserver", class {
      constructor(callback: () => void) { resize = callback; }
      observe() {}
      disconnect() {}
    });
    try {
      const copy = "First complete sentence. More detail follows.";
      const { rerender } = render(
        <EffectNoteClamp subject="Physical">{copy}</EffectNoteClamp>,
      );
      const body = screen.getByText(copy);
      body.style.lineHeight = "20px";
      body.style.setProperty("--note-lines", "6");
      let height = 120;
      Object.defineProperty(body, "offsetHeight", { get: () => height });
      act(resize);
      expect(screen.queryByRole("button")).toBeNull();
      height = 140;
      act(resize);
      const trigger = within(body).getByRole("button", {
        name: "Expand Physical notes",
      });
      expect(trigger).toHaveTextContent(/^$/);
      expect(body.firstChild?.textContent).toBe("First complete sentence.");
      const remainder = controlledPanel(trigger);
      expect(remainder).toHaveTextContent("More detail follows.");
      expect(remainder).toHaveAttribute("aria-hidden", "true");
      trigger.focus();
      await user.keyboard("{Enter}");
      expect(trigger).toHaveAccessibleName("Collapse Physical notes");
      expect(remainder).toHaveAttribute("aria-hidden", "false");
      expect(body.textContent).toBe(copy);
      await user.keyboard(" ");
      expect(trigger).toHaveFocus();
      expect(remainder).toHaveAttribute("aria-hidden", "true");
      body.style.removeProperty("--note-lines");
      act(resize);
      expect(screen.queryByRole("button")).toBeNull();
      expect(body).toHaveTextContent(copy);
      body.style.setProperty("--note-lines", "6");
      rerender(<EffectNoteClamp subject="Physical">One long sentence.</EffectNoteClamp>);
      expect(screen.queryByRole("button")).toBeNull();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("keeps keyboard focus on the same interaction trigger through both changes", async () => {
    const user = userEvent.setup();
    const onSelect = vi.fn();
    render(
      <InteractionsSectionView
        groups={[group]}
        onSelectInteraction={onSelect}
      />,
    );
    const link = screen.getByRole("link", { name: "Alcohol" });
    const trigger = screen.getByRole("button", {
      name: "Expand Alcohol interaction rationale",
    });
    const panel = controlledPanel(trigger);
    expect(panel).not.toBeVisible();
    expect(link).toHaveAttribute("href", "/alcohol");
    await user.click(link);
    expect(onSelect).toHaveBeenCalledExactlyOnceWith("Alcohol");
    await user.tab();
    expect(trigger).toHaveFocus();
    await user.keyboard("{Enter}");
    expect(trigger).toHaveFocus();
    expect(trigger).toHaveAccessibleName(
      "Collapse Alcohol interaction rationale",
    );
    expect(trigger).toHaveAttribute("aria-expanded", "true");
    expect(panel).toBeVisible();
    expect(panel).toHaveTextContent("Alcohol rationale");
    expect(screen.getAllByText("Alcohol")).toEqual([link]);
    expect(screen.getByText("Definition")).toBeVisible();
    expect(link).toBeVisible();
    await user.keyboard(" ");
    expect(trigger).toHaveFocus();
    expect(trigger).toHaveAttribute("aria-expanded", "false");
    expect(panel).not.toBeVisible();
    expect(onSelect).toHaveBeenCalledTimes(1);
  });

  it("exposes exactly the actions available on each other kind of chip", async () => {
    const user = userEvent.setup();
    render(<InteractionsSectionView groups={[group]} />);
    const chip = screen.getByRole("button", {
      name: "Expand GHB/GBL interaction rationale",
    });
    expect(chip).toHaveTextContent("GHB/GBL");
    await user.click(screen.getByText("GHB/GBL"));
    expect(controlledPanel(chip)).toHaveTextContent("GHB/GBL rationale");
    expect(screen.getAllByText("GHB/GBL")).toHaveLength(1);
    expect(chip).toHaveFocus();
    expect(screen.queryByRole("link", { name: "GHB/GBL" })).toBeNull();
    expect(screen.getByRole("link", { name: "Caffeine" })).toHaveAttribute(
      "href",
      "/caffeine",
    );
    expect(screen.queryByRole("button", { name: /Caffeine/ })).toBeNull();
    expect(screen.getByText("Other").closest("a,button")).toBeNull();
  });

  it("separates effect navigation and expansion, even for repeated names", async () => {
    const user = userEvent.setup();
    const onSelect = vi.fn();
    render(<Effects onSelect={onSelect} />);
    const [first, second] = screen.getAllByRole("button", {
      name: "Expand Sedation effect description",
    });
    const link = screen.getAllByRole("link", { name: "Sedation" })[0];
    expect(controlledPanel(first)).not.toBe(controlledPanel(second));
    await user.click(link);
    expect(onSelect).toHaveBeenCalledExactlyOnceWith("sedation");
    await user.tab();
    await user.keyboard("{Enter}");
    expect(first).toHaveFocus();
    expect(second).toHaveAttribute("aria-expanded", "false");
    const chip = link.closest('[data-token="public-name-chip"]');
    expect(chip).toContainElement(first);
    expect(chip).toContainElement(controlledPanel(first));
    expect(chip?.querySelector("a svg use")).toBeInTheDocument();
    expect(screen.getAllByText("Sedation")).toHaveLength(2);
    expect(within(controlledPanel(first)).getByText("First")).toBeVisible();
    expect(within(controlledPanel(first)).getByText("Detail")).toBeVisible();
    await user.keyboard("{Enter}");
    expect(first).toHaveFocus();
    expect(controlledPanel(first)).not.toBeVisible();
    expect(chip?.querySelector("a svg use")).toBeNull();
    expect(link).toBeVisible();
    expect(onSelect).toHaveBeenCalledTimes(1);
  });

  it("only corrects the scroll when switching effects would hide the trigger", async () => {
    const user = userEvent.setup();
    render(
      <section id="subjective-effects" style={{ scrollMarginTop: "120px" }}>
        <Effects onSelect={vi.fn()} />
      </section>,
    );
    const [first, second] = screen.getAllByRole("button", {
      name: "Expand Sedation effect description",
    });
    const scroll = vi.spyOn(window, "scrollBy").mockImplementation(() => {});
    const initial = vi
      .spyOn(first, "getBoundingClientRect")
      .mockReturnValue(new DOMRect(0, 150, 44, 44));
    const bounds = vi.spyOn(second, "getBoundingClientRect");
    bounds.mockImplementation(() =>
      new DOMRect(0, second.getAttribute("aria-expanded") === "true" ? 60 : 300, 44, 44),
    );
    try {
      await user.click(first);
      await user.click(second);
      expect(second).toHaveFocus();
      expect(scroll).toHaveBeenCalledExactlyOnceWith({
        top: -240,
        behavior: "instant",
      });
      await user.click(second);
      expect(scroll).toHaveBeenCalledTimes(1);
    } finally {
      scroll.mockRestore();
      initial.mockRestore();
      bounds.mockRestore();
    }
  });

  it("identifies the journal menu by its action", () => {
    render(
      <JournalLogMenu
        slug="example"
        routeKey="oral"
        routeLabel="Oral"
        appIds={["piru"]}
      />,
    );
    const trigger = screen.getByRole("button", { name: "Log a dose: Oral" });
    expect(trigger).toHaveAttribute("aria-haspopup", "menu");
    expect(trigger).toHaveTextContent("Log");
  });

  it("keeps biography links outside the button and reachable after expansion", async () => {
    const user = userEvent.setup();
    render(
      <HistoryCultureSectionView
        model={{
          sections: [
            {
              id: "people",
              icon: "lucide:user",
              heading: "Notable Individuals",
              isNotableIndividuals: true,
              hasContent: false,
              fullContent: null,
              subsections: [
                {
                  id: "person",
                  heading: "Person",
                  content: <a href="#source">Source</a>,
                },
              ],
            },
          ],
        }}
      />,
    );
    const history = screen.getByRole("button", {
      name: /Expand Full history/i,
    });
    const source = screen.getByText("Source");
    expect(source).not.toBeVisible();
    await user.click(history);
    const person = within(controlledPanel(history)).getByRole("button", {
      name: "Person",
    });
    await user.click(person);
    expect(person).toHaveFocus();
    await user.tab();
    expect(
      within(controlledPanel(person)).getByRole("link", { name: "Source" }),
    ).toHaveFocus();
    await user.click(history);
    expect(source).not.toBeVisible();
    await user.click(history);
    expect(source).toBeVisible();
    expect(person).toHaveAttribute("aria-expanded", "true");
  });

  it("keeps organ findings visible and names the optional content", async () => {
    const user = userEvent.setup();
    render(
      <ToxicitySubsectionView
        model={{
          lethal: { ld50: [], hasLegacy: false, hasNotes: false },
          organs: [
            {
              system: "Hepatic",
              hasFindings: true,
              hasNotes: true,
              hasMechanism: true,
            },
            {
              system: "Renal",
              hasFindings: false,
              hasNotes: true,
              hasMechanism: false,
            },
            {
              system: "Cardiovascular",
              hasFindings: true,
              hasNotes: false,
              hasMechanism: false,
            },
          ],
          hasLegacyOrgan: false,
          carcinogenicity: {
            level: null,
            evidence: null,
            hasDescription: false,
          },
          antibiotic: { level: null, hasDescription: false },
        }}
        slots={{
          organs: [
            {
              findings: "Findings",
              notes: "Extra notes",
              mechanism: "Extra mechanism",
            },
            { notes: "Standalone notes" },
            { findings: "Standalone finding" },
          ],
        }}
      />,
    );
    const trigger = screen.getByRole("button", {
      name: /Hepatic .* Mechanism and notes/,
    });
    expect(screen.getByText("Findings")).toContainElement(trigger);
    expect(trigger).toHaveTextContent(/^$/);
    expect(screen.getByText("Standalone notes")).toBeVisible();
    expect(screen.getByText("Standalone finding")).toBeVisible();
    expect(screen.getAllByRole("button")).toEqual([trigger]);
    expect(controlledPanel(trigger)).not.toBeVisible();
    await user.click(trigger);
    expect(trigger).toHaveFocus();
    expect(controlledPanel(trigger)).toHaveTextContent("Extra notes");
    expect(controlledPanel(trigger)).toHaveTextContent("Extra mechanism");
    await user.keyboard(" ");
    expect(trigger).toHaveFocus();
    expect(controlledPanel(trigger)).not.toBeVisible();
  });
});
