// @vitest-environment jsdom
import { useState, type ReactNode } from "react";
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Slots } from "@/features/article/EditSlots";
import { ReferenceCitationList } from "./ReferenceList";

beforeEach(() => {
  Object.defineProperty(HTMLElement.prototype, "scrollIntoView", {
    configurable: true,
    value: vi.fn(),
  });
});

afterEach(() => {
  window.history.replaceState(null, "", "/");
  Reflect.deleteProperty(HTMLElement.prototype, "scrollIntoView");
});

function Panel({ id, children }: { id: string; children?: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        aria-label={id === "other" ? "Expand other" : `Ouvrir ${id}`}
        aria-controls={id}
        aria-expanded={open}
        onClick={() => setOpen((wasOpen) => !wasOpen)}
      />
      <div id={id} hidden={!open}>{children}</div>
    </>
  );
}

const citations = [
  { number: 1, role: "reference", anchorId: "ref1", label: "Book", url: "", referenceId: "book", favicon: null },
  { number: 2, role: "reference", anchorId: "ref2", label: "Paper", url: "https://example.org", referenceId: "paper", favicon: null },
] as const;

it("keeps the published source available while the reader edits the URL", () => {
  render(<Slots.Provider value={{ action: null, reference: () => <span>https://draft.example.org</span> }}>
    <ReferenceCitationList citations={citations} />
  </Slots.Provider>);
  const link = screen.getByRole("link", { name: /Open source/ });
  expect(link).toHaveAttribute("href", "https://example.org");
  expect(link).toHaveAttribute("target", "_blank");
  expect(screen.getAllByText("https://draft.example.org")).toHaveLength(2);
});

function Passage() {
  return (
    <>
      <Panel id="other" />
      <a id="cite-use-book-2" className="theme-citation-marker" data-reference-id="book" href="#ref1">Visible</a>
      <Panel id="outer">
        <Panel id="inner">
          <a id="cite-use-book-1" className="theme-citation-marker" data-reference-id="book" href="#ref1">Hidden</a>
        </Panel>
      </Panel>
      <ReferenceCitationList
        citations={citations}
        visibleLimit={1}
        referenceBacklinks={{
          book: [
            { href: "#cite-use-book-1", referenceId: "book", label: "1", occurrenceIndex: 0 },
            { href: "#cite-use-book-2", referenceId: "book", label: "2", occurrenceIndex: 1 },
          ],
        }}
      />
    </>
  );
}

it("returns to the requested occurrence after a reorder, opening only its translated ancestors", async () => {
  const user = userEvent.setup();
  render(<Passage />);
  await user.click(screen.getByRole("link", { name: "Go to use 1 of citation 1" }));
  await waitFor(() => expect(screen.getByText("Hidden")).toHaveFocus());
  expect(screen.getByText("Hidden")).toBeVisible();
  expect(location.hash).toBe("#cite-use-book-1");
  expect(screen.getByRole("button", { name: "Expand other" })).toHaveAttribute("aria-expanded", "false");

  await user.click(screen.getByRole("link", { name: "Go to use 2 of citation 1" }));
  await waitFor(() => expect(screen.getByText("Visible")).toHaveFocus());
  expect(screen.getByText("Hidden")).toBeVisible();
  expect(screen.getByRole("button", { name: "Expand other" })).toHaveAttribute("aria-expanded", "false");
});

it("reveals the exact hidden marker on a direct link", async () => {
  window.history.replaceState(null, "", "#cite-use-book-1");
  render(<Passage />);
  await waitFor(() => expect(screen.getByText("Hidden")).toHaveFocus());
  expect(screen.getByRole("button", { name: "Expand other" })).toHaveAttribute("aria-expanded", "false");
});

it("keeps the count button above the extra references and makes the first new link next on Tab", async () => {
  const user = userEvent.setup();
  render(<Passage />);
  const button = screen.getByRole("button", { name: "Show 1 more citations" });
  await user.click(button);
  expect(button).toHaveFocus();
  await user.tab();
  expect(screen.getByRole("link", { name: /^Paper\s*\(opens in a new tab\)$/ })).toHaveFocus();
  await user.tab({ shift: true });
  await user.keyboard("{Enter}");
  expect(button).toHaveFocus();
  expect(screen.queryByRole("link", { name: /^Paper/ })).toBeNull();
});

it("opens a hidden reference by hash only once, without taking focus on manual reopen", async () => {
  const user = userEvent.setup();
  window.history.replaceState(null, "", "#ref2");
  render(<Passage />);
  await waitFor(() => expect(document.getElementById("ref2")).toHaveFocus());
  const button = screen.getByRole("button", { name: "Show only the first 1 citations" });
  await user.click(button);
  await user.click(button);
  expect(button).toHaveFocus();
});

it("selects the inactive route before focusing its nested note", async () => {
  const user = userEvent.setup();
  function Routes() {
    const [route, setRoute] = useState("one");
    return (
      <Tabs value={route} onValueChange={setRoute}>
        <TabsList>
          <TabsTrigger value="one">First</TabsTrigger>
          <TabsTrigger value="two">Second</TabsTrigger>
        </TabsList>
        <TabsContent value="one" forceMount hidden={route !== "one"} />
        <TabsContent value="two" forceMount hidden={route !== "two"}>
          <Panel id="note">
            <a id="cite-use-book-1" className="theme-citation-marker" data-reference-id="book" href="#ref1">Note</a>
          </Panel>
        </TabsContent>
      </Tabs>
    );
  }
  render(
    <>
      <Routes />
      <ReferenceCitationList
        citations={citations}
        referenceBacklinks={{
          book: [{ href: "#cite-use-book-1", referenceId: "book", label: "1", occurrenceIndex: 0 }],
        }}
      />
    </>,
  );
  await user.click(screen.getByRole("link", { name: "Go to use 1 of citation 1" }));
  await waitFor(() => expect(screen.getByText("Note")).toHaveFocus());
  expect(screen.getByRole("tab", { name: "Second", selected: true })).toBeVisible();
  expect(screen.getByText("Note")).toBeVisible();
});

it("keeps full DOM and hash-jump parity on large lists while skipping bulk reveal animations", async () => {
  const user = userEvent.setup();
  const largeCitations = Array.from({ length: 35 }, (_, index) => ({
    number: index + 1,
    role: "reference" as const,
    anchorId: `ref-item-${index + 1}`,
    label: `Reference study ${index + 1}`,
    url: `https://example.org/study-${index + 1}`,
    referenceId: `item-${index + 1}`,
    favicon: null,
  }));

  render(
    <ReferenceCitationList
      citations={largeCitations}
      referenceBacklinks={{
        "item-30": [
          { href: "#cite-use-item-30-1", referenceId: "item-30", label: "1", occurrenceIndex: 0 },
        ],
      }}
    />,
  );

  await user.click(screen.getByRole("button", { name: "Show 25 more citations" }));
  const items = document.querySelectorAll("li.theme-reference-item");
  expect(items).toHaveLength(35);
  expect(document.querySelectorAll(".theme-reveal-enter")).toHaveLength(0);

  const item30 = document.getElementById("ref-item-30");
  expect(item30).not.toBeNull();
  expect(item30?.textContent).toContain("Reference study 30");
  expect(item30?.querySelector("a[href='https://example.org/study-30']")).not.toBeNull();
  expect(item30?.querySelector("a[href='#cite-use-item-30-1']")).not.toBeNull();
  expect(item30?.querySelector(".hyphenate")).toBeNull();
  expect(item30?.querySelector(".text-pretty")).toBeNull();

  // Collapse and verify deep hash jump reveals and focuses #ref-item-30
  await user.click(screen.getByRole("button", { name: "Show only the first 10 citations" }));
  expect(document.getElementById("ref-item-30")).toBeNull();

  act(() => {
    window.history.replaceState(null, "", "#ref-item-30");
    window.dispatchEvent(new HashChangeEvent("hashchange"));
  });
  await waitFor(() => expect(document.getElementById("ref-item-30")).toHaveFocus());
});
