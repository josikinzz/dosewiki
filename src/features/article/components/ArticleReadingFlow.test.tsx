// @vitest-environment jsdom
import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  moveSection,
  setReadingLayout,
} from "@/features/reading-layout/readingLayoutStore";
import {
  ArticleOpening,
  ArticleReadingFlow,
  ReadingSection,
} from "./ArticleReadingFlow.client";

function article(showWarning = false) {
  return (
    <ArticleReadingFlow
      className="theme-article-reorder"
      warnings={showWarning ? <div role="alert">Important warning</div> : null}
      opening={
        <ArticleOpening
          title="Substance"
          heading={<h1>Substance</h1>}
          facts={<button>Names</button>}
          dosageSection={
            <ReadingSection section="dosage-duration">
              <button>Log</button>
            </ReadingSection>
          }
        />
      }
    >
      <ReadingSection section="subjective-effects">
        <button>Effects</button>
      </ReadingSection>
      <ReadingSection section="pharmacology">
        <button>Binding sites</button>
      </ReadingSection>
      <ReadingSection section="harm-potential">
        <button>Toxicity</button>
      </ReadingSection>
    </ArticleReadingFlow>
  );
}

afterEach(() => {
  act(() => setReadingLayout("guide"));
  vi.unstubAllGlobals();
});

describe("article reading flow", () => {
  it("includes the sheet once in the initial HTML, before JavaScript measures the viewport", () => {
    const root = document.createElement("div");
    root.innerHTML = renderToStaticMarkup(article());
    const sheet = root.querySelector(".theme-article-infobox");
    expect(
      sheet?.querySelector('[data-section="dosage-duration"]'),
    ).toHaveTextContent("Log");
    expect(
      root.querySelectorAll('[data-section="dosage-duration"]'),
    ).toHaveLength(1);
  });

  it("names the substance before a phone warning and never puts facts before it", () => {
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: query === "(width < 768px)",
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }));
    render(article(true));
    const warning = screen.getByRole("alert");
    const before = (a: HTMLElement, b: HTMLElement) =>
      Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
    expect(before(screen.getByRole("heading"), warning)).toBe(true);
    expect(before(warning, screen.getByText("Names"))).toBe(true);

    act(() => moveSection("dosage-duration", "introduction", "before"));
    expect(before(screen.getByRole("alert"), screen.getByText("Log"))).toBe(
      true,
    );
    expect(screen.getAllByRole("alert")).toHaveLength(1);
  });

  it("puts the next displayed section next on Tab in a compact reading preset", async () => {
    const user = userEvent.setup();
    setReadingLayout("reference");
    render(article());
    screen.getByText("Log").focus();
    await user.tab();
    expect(screen.getByText("Binding sites")).toHaveFocus();
  });

  it("reorders the sheet without replacing the selected control", async () => {
    const user = userEvent.setup();
    vi.stubGlobal("matchMedia", () => ({
      matches: true,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }));
    setReadingLayout("reference");
    render(article());
    const log = screen.getByText("Log");
    log.focus();
    act(() => moveSection("dosage-duration", "pharmacology", "after"));
    expect(screen.queryByRole("complementary")).toBeNull();
    expect(log).toHaveFocus();
    await user.tab();
    expect(screen.getByText("Toxicity")).toHaveFocus();
    await user.tab({ shift: true });
    expect(log).toHaveFocus();
    act(() => setReadingLayout("guide"));
    expect(screen.getByRole("complementary")).toContainElement(log);
    expect(log).toHaveFocus();
  });
});
