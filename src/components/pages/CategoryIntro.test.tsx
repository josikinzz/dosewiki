// @vitest-environment jsdom
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { CategoryIntro } from "./CategoryIntro";

vi.mock("@/i18n/server", () => ({
  t: (key: string) => key,
  getRequestLocale: () => "en",
}));

function controlledElement(trigger: HTMLElement): HTMLElement {
  const id = trigger.getAttribute("aria-controls");
  expect(id).toBeTruthy();
  const target = id ? document.getElementById(id) : null;
  expect(target).not.toBeNull();
  return target!;
}

describe("CategoryIntro", () => {
  it("keeps a single-paragraph compact intro unbroken inside one paragraph with inline ProseDisclosure", async () => {
    const user = userEvent.setup();
    const { container } = render(
      <CategoryIntro
        activeTab="psychedelic"
        compact
        content={{
          definition:
            "**Psychedelics** alter perception via [5-HT2A](https://example.com/5ht2a). The name comes from the Greek *psyche* and *delos*.",
        }}
      />,
    );

    const body = container.querySelector(".substance-intro-body");
    expect(body).toHaveAttribute("data-expanded", "false");
    expect(body).not.toHaveClass("text-start");

    const paragraphs = container.querySelectorAll<HTMLParagraphElement>(".substance-intro p");
    expect(paragraphs).toHaveLength(1);
    const paragraph = paragraphs[0]!;

    expect(within(paragraph).getByText("Psychedelics").tagName).toBe("STRONG");
    expect(within(paragraph).getByRole("link", { name: "5-HT2A" })).toHaveAttribute(
      "href",
      "https://example.com/5ht2a",
    );

    const trigger = within(paragraph).getByRole("button", {
      name: "More about this class",
    });
    expect(trigger.closest(".theme-prose-disclosure")).not.toBeNull();
    expect(trigger).toHaveAttribute("aria-expanded", "false");

    const controlled = controlledElement(trigger);
    expect(controlled).not.toBeVisible();
    expect(controlled.textContent).toContain("The name comes from the Greek");

    await user.click(trigger);

    expect(body).toHaveAttribute("data-expanded", "true");
    expect(body).toHaveClass("text-start");
    expect(container.querySelectorAll(".substance-intro p")).toHaveLength(1);
    expect(paragraph.textContent).toBe(
      "Psychedelics alter perception via 5-HT2A. The name comes from the Greek psyche and delos.",
    );
    expect(within(paragraph).getByText("psyche").tagName).toBe("EM");
    expect(controlled).toBeVisible();
    expect(trigger).toHaveAttribute("aria-expanded", "true");
    expect(trigger).toHaveAccessibleName("Hide class details");
    expect(controlledElement(trigger)).toBe(controlled);
    expect(trigger).toHaveFocus();

    await user.click(trigger);

    expect(body).toHaveAttribute("data-expanded", "false");
    expect(controlled).not.toBeVisible();
    expect(trigger).toHaveAttribute("aria-expanded", "false");
  });

  it("renders multi-paragraph compact definitions with ProseDisclosure at the end of the final paragraph when expanded", async () => {
    const user = userEvent.setup();
    const { container } = render(
      <CategoryIntro
        activeTab="stimulant"
        compact
        content={{
          definition:
            "**Stimulants** speed up the central nervous system. They raise dopamine and noradrenaline.\n\nSecond paragraph with *emphasis*.\n\nFinal paragraph with [reference](https://example.com/ref).",
        }}
      />,
    );

    const body = container.querySelector(".substance-intro-body");
    expect(body).toHaveAttribute("data-expanded", "false");

    const collapsedTrigger = screen.getByRole("button", {
      name: "More about this class",
    });
    expect(controlledElement(collapsedTrigger)).not.toBeNull();
    expect(screen.getByText("They raise dopamine and noradrenaline.")).not.toBeVisible();
    expect(screen.getByText(/Second paragraph with/)).not.toBeVisible();
    expect(screen.getByText(/Final paragraph with/)).not.toBeVisible();

    const firstParagraphBefore = container.querySelector<HTMLParagraphElement>(
      ".substance-intro-body > p",
    )!;
    expect(within(firstParagraphBefore).getByRole("button")).toBe(collapsedTrigger);

    await user.click(collapsedTrigger);

    expect(body).toHaveAttribute("data-expanded", "true");
    expect(body).toHaveClass("text-start");

    const paragraphs = Array.from(
      container.querySelectorAll<HTMLParagraphElement>(".substance-intro-body p"),
    );
    expect(paragraphs).toHaveLength(3);
    expect(paragraphs[0]!.textContent).toBe(
      "Stimulants speed up the central nervous system. They raise dopamine and noradrenaline.",
    );
    // Disclosure must NOT be stranded in paragraph 1.
    expect(within(paragraphs[0]!).queryByRole("button")).toBeNull();
    expect(within(paragraphs[1]!).queryByRole("button")).toBeNull();
    expect(within(paragraphs[1]!).getByText("emphasis").tagName).toBe("EM");

    const expandedTrigger = within(paragraphs[2]!).getByRole("button", {
      name: "Hide class details",
    });
    expect(expandedTrigger.closest(".theme-prose-disclosure")).not.toBeNull();
    expect(expandedTrigger).toHaveAttribute("aria-expanded", "true");
    expect(controlledElement(expandedTrigger)).not.toBeNull();
    expect(expandedTrigger).toHaveFocus();
    expect(within(paragraphs[2]!).getByRole("link", { name: "reference" })).toBeVisible();

    await user.click(expandedTrigger);

    const recollapsedTrigger = within(paragraphs[0]!).getByRole("button", {
      name: "More about this class",
    });
    expect(recollapsedTrigger).toHaveAttribute("aria-expanded", "false");
    expect(recollapsedTrigger).toHaveFocus();
    expect(controlledElement(recollapsedTrigger)).not.toBeNull();
  });

  it("places the hallucinogens atypical note in a separate paragraph with trailing ProseDisclosure when expanded", async () => {
    const user = userEvent.setup();
    const { container } = render(
      <CategoryIntro
        activeTab="super:hallucinogens"
        compact
        content={{
          definition:
            "**Hallucinogens** alter perception, mood, and thought. There are three main subclasses.",
        }}
      />,
    );

    expect(
      screen.getByText("This index also lists atypical hallucinogens."),
    ).not.toBeVisible();

    const trigger = screen.getByRole("button", { name: "More about this class" });
    await user.click(trigger);

    const paragraphs = Array.from(
      container.querySelectorAll<HTMLParagraphElement>(".substance-intro-body p"),
    );
    expect(paragraphs).toHaveLength(2);
    expect(paragraphs[0]!.textContent).toBe(
      "Hallucinogens alter perception, mood, and thought. There are three main subclasses.",
    );
    expect(within(paragraphs[0]!).queryByRole("button")).toBeNull();
    expect(paragraphs[1]!.textContent).toBe("This index also lists atypical hallucinogens.");
    const collapseButton = within(paragraphs[1]!).getByRole("button", {
      name: "Hide class details",
    });
    expect(collapseButton).toHaveAttribute("aria-expanded", "true");
    expect(controlledElement(collapseButton)).not.toBeNull();
  });

  it("handles a single-sentence first paragraph followed by extra paragraphs", async () => {
    const user = userEvent.setup();
    const { container } = render(
      <CategoryIntro
        activeTab="gabaergic"
        compact
        content={{
          definition: "**Sedative-hypnotics** slow neural activity.\n\nOpioids have their own category.",
        }}
      />,
    );

    const trigger = screen.getByRole("button", { name: "More about this class" });
    const controlled = controlledElement(trigger);
    expect(controlled).not.toBeVisible();
    expect(controlled.textContent).toBe("Opioids have their own category.");

    await user.click(trigger);

    expect(controlled).toBeVisible();
    const paragraphs = Array.from(
      container.querySelectorAll<HTMLParagraphElement>(".substance-intro-body p"),
    );
    expect(paragraphs).toHaveLength(2);
    expect(within(paragraphs[0]!).queryByRole("button")).toBeNull();
    const collapseButton = within(paragraphs[1]!).getByRole("button", {
      name: "Hide class details",
    });
    expect(controlledElement(collapseButton)).toBe(controlled);
  });

  it("omits the disclosure button for single-sentence definitions and keeps broken-boundary Markdown intact", () => {
    const { rerender, container } = render(
      <CategoryIntro
        activeTab="opioid"
        compact
        content={{ definition: "**Opioids** relieve pain." }}
      />,
    );

    expect(screen.queryByRole("button")).toBeNull();
    expect(container.querySelectorAll(".substance-intro p")).toHaveLength(1);
    expect(screen.getByText("Opioids").tagName).toBe("STRONG");

    rerender(
      <CategoryIntro
        activeTab="opioid"
        compact
        content={{ definition: "**First. Still bold** remains intact." }}
      />,
    );

    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.getByText("First. Still bold").tagName).toBe("STRONG");
  });

  it("keeps non-compact mode untouched inside CategoryIntroFrame", () => {
    render(
      <CategoryIntro
        activeTab="tryptamine"
        content={{ definition: "**Tryptamines** share an indole ring. More detail follows." }}
      />,
    );

    const section = screen.getByRole("region", {
      name: "Substance index tab introduction",
    });
    expect(section).toBeVisible();
    expect(within(section).getByText("Tryptamines").tagName).toBe("STRONG");
    expect(within(section).getByText(/More detail follows\./)).toBeVisible();
    expect(screen.queryByRole("button")).toBeNull();
  });
});
