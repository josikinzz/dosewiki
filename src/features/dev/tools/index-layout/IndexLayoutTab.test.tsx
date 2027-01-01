// @vitest-environment jsdom
import { useState } from "react";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import type { DevCommitControls } from "../../pages/useDevModeSaveActions";
import { IndexLayoutTab } from "./IndexLayoutTab";
import { buildBoard } from "./boardModel";
import { addSlug, moveSlug } from "./layoutOps";
import type { ManualIndexConfig } from "./types";

vi.setConfig({ testTimeout: 15_000 });

const original: ManualIndexConfig = {
  version: 1,
  categories: [
    {
      key: "psychedelic", label: "Psychedelic", iconKey: "psychedelic", drugs: [],
      sections: [
        { key: "common", label: "Common", drugs: ["lsd", "dmt"] },
        { key: "lysergamides", label: "Lysergamides", drugs: ["lsd", "missing", "hidden"] },
      ],
    },
    {
      key: "dissociative", label: "Dissociative", iconKey: "dissociative",
      drugs: ["ketamine", "nitrous", "pcp", "dck"], sections: [],
    },
    { key: "nootropic", label: "Nootropic", iconKey: "nootropic", drugs: [], sections: [] },
  ],
};
const records = ["LSD", "DMT", "DXM", "Hidden", "Direct", "Ketamine", "Nitrous", "PCP", "DCK", "Reports"].map((name, id) => ({
  id, name, slug: name === "DXM" ? "dextromethorphan" : name.toLowerCase(), isHidden: name === "Hidden", isDirectUrlOnly: name === "Direct",
}));
const library = {
  allSubstanceRecords: records,
  allSubstancesBySlug: new Map(records.map((item) => [item.slug, item])),
};
const requestCommit = vi.fn();
const download = vi.fn();
let editor: { psychoactiveIndexManual: ManualIndexConfig; replacePsychoactiveIndexManual: (value: ManualIndexConfig) => void };

vi.mock("@/data/SubstanceIndexProvider", () => ({ useLibrary: () => library }));
vi.mock("../../context/DevModeContext", () => ({
  useDevMode: () => ({
    ...editor,
    chemicalIndexManual: original,
    mechanismIndexManual: original,
    getOriginalPsychoactiveIndexManual: () => original,
    getOriginalChemicalIndexManual: () => original,
    getOriginalMechanismIndexManual: () => original,
  }),
}));

function Harness(props: Partial<DevCommitControls>) {
  const [manual, replace] = useState(original);
  editor = { psychoactiveIndexManual: manual, replacePsychoactiveIndexManual: replace };
  const pending = manual !== original;
  return (
    <IndexLayoutTab
      commit={{
        destination: "proposal", notice: null, rebase: null, isSaving: false, hasPendingChanges: pending,
        blockedReason: null, canCommit: pending, requestCommit, dismissNotice: vi.fn(), health: null, dialog: null,
        scope: [], ...props,
      }}
      hasDatasetChanges={pending}
      datasetMarkdown="+ changes"
      onCopyDatasetMarkdown={async () => {}}
      onDownloadDatasetMarkdown={download}
    />
  );
}

beforeEach(() => {
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  HTMLElement.prototype.scrollIntoView = vi.fn();
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.clearAllMocks();
  Reflect.deleteProperty(HTMLElement.prototype, "scrollIntoView");
});

const button = (name: string | RegExp) => screen.getByRole("button", { name });
const tab = (name: string) => screen.getByRole("tab", { name });

it("links public substances separately from editing controls and keeps unavailable entries as text", async () => {
  const user = userEvent.setup();
  render(<Harness />);
  const category = screen.getByRole("link", { name: "Psychedelic (opens in a new tab)" });
  expect(category).toHaveAttribute("href", "/category/psychedelic");
  expect(category).toHaveAttribute("target", "_blank");
  expect(screen.getByRole("link", { name: /Psychedelic — Lysergamides/ })).toHaveAttribute("href", "/chemical-classes/lysergamide");
  const heading = screen.getByRole("heading", { level: 3, name: /Common/ });
  const section = within(heading).getByRole("link");
  expect(section).toHaveAttribute("href", "/category/psychedelic#common-list-heading");
  expect(section).toHaveAttribute("target", "_blank");
  expect(within(heading).getByText("2")).toBeVisible();
  expect(button("Edit the Common section")).toBeVisible();
  expect(screen.queryByRole("button", { name: /Collapse Psychedelic/ })).toBeNull();
  const common = within(screen.getByRole("list", { name: /Psychedelic, Common/ }));
  const link = common.getByRole("link", { name: /LSD/ });
  expect(link).toHaveAttribute("href", "/lsd");
  expect(link).toHaveAttribute("target", "_blank");
  expect(link.querySelector("button")).toBeNull();
  const second = within(screen.getByRole("list", { name: /Psychedelic, Lysergamides/ }));
  expect(second.getAllByRole("link")).toHaveLength(1);
  expect(second.getByRole("link")).toHaveAttribute("href", "/lsd");
  expect(second.getByText("Missing")).toBeVisible();
  expect(second.getByRole("button", { name: "More actions for Hidden" })).toBeVisible();
  await user.click(button("Show 1 hidden"));
  const tray = within(screen.getByRole("list", { name: "Substances missing from this index" }));
  expect(tray.getByRole("button", { name: "Place Direct in the index" })).toBeVisible();
  expect(tray.getAllByRole("link")).toHaveLength(1);
  expect(tray.getByRole("link")).toHaveAttribute("href", "/dextromethorphan");
});

it("keeps draft headings and unpublished groups plain and resolves each published dataset independently", () => {
  const draft = structuredClone(original);
  draft.categories[0].sections[0].label = "My new section";
  draft.categories[1].label = "New category";
  const board = buildBoard(draft, library.allSubstancesBySlug, { dataset: "psychoactive", original });
  expect(board[0].sections.find((section) => section.label === "My new section")?.href).toBeUndefined();
  expect(board[1].href).toBeUndefined();
  expect(board[2].href).toBeUndefined();
  const chemical = buildBoard(original, library.allSubstancesBySlug, { dataset: "chemical", original });
  expect(chemical[0].href).toBeUndefined();
  expect(chemical[0].sections[1].href).toBe("/chemical-classes/lysergamide");
  const mechanism = buildBoard(original, library.allSubstancesBySlug, { dataset: "mechanism", original });
  expect(mechanism[0].href).toBeUndefined();
  expect(mechanism[0].sections[1].href).toBeUndefined();
  const layout = { version: 1, categories: [{ ...original.categories[1], key: "nmda", label: "NMDA" }] };
  const [linked] = buildBoard(layout, library.allSubstancesBySlug, {
    dataset: "mechanism", original: layout,
    getMechanismSummary: (slug) => ({ slug, name: "NMDA", total: 4 }),
  });
  expect(linked.href).toBe("/mechanism/nmda");
});

it("keeps both placements on duplicate moves and still allows sorting and valid transfers", () => {
  const from = { categoryKey: "psychedelic", sectionKey: "common" };
  const to = { ...from, sectionKey: "lysergamides" };
  expect(moveSlug(original, from, "lsd", to, 0)).toBe(original);
  expect(moveSlug(original, from, "lsd", to)).toBe(original);
  expect(addSlug(original, to, "LSD", 1)).toBe(original);
  expect(addSlug(original, from, "dxm", 1).categories[0].sections[0].drugs).toEqual(["lsd", "dxm", "dmt"]);
  expect(moveSlug(original, from, "lsd", from, 1).categories[0].sections[0].drugs).toEqual(["dmt", "lsd"]);
  const moved = moveSlug(original, from, "dmt", to, 0);
  expect(moved.categories[0].sections.map((section) => section.drugs)).toEqual([["lsd"], ["dmt", "lsd", "missing", "hidden"]]);
});

it.each([
  ["mouse", "row"], ["mouse", "list"], ["keyboard", "row"], ["keyboard", "list"],
])("rejects a duplicate %s drop on a %s without changing history", async (sensor, target) => {
  const user = userEvent.setup();
  render(<Harness />);
  const handle = button(/Drag LSD.*Common/);
  const list = screen.getByRole("list", { name: /Psychedelic, Lysergamides/ });
  const destination = target === "row" ? list.firstElementChild : list;
  // Supply geometry only. Both sensors, collision detection and drop handlers run normally.
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
    if (this === destination) return new DOMRect(300, 100, 200, 40);
    if (this === handle.closest("li") || this.parentElement?.style.position === "fixed") return new DOMRect(10, 100, 200, 40);
    return new DOMRect(0, 0, 0, 0);
  });
  if (sensor === "mouse") {
    fireEvent.mouseDown(handle, { button: 0, clientX: 20, clientY: 110 });
    fireEvent.mouseMove(document, { clientX: 30, clientY: 110 });
    fireEvent.mouseMove(document, { clientX: 310, clientY: 110 });
    fireEvent.mouseUp(document);
  } else {
    handle.focus();
    await user.keyboard("[Space][ArrowRight][Space]");
  }
  expect(screen.getByRole("region", { name: "History" })).toHaveTextContent("LSD is already in Lysergamides. No changes made.");
  expect(editor.psychoactiveIndexManual).toBe(original);
  expect(button(/Undo/)).toBeDisabled();
  expect(screen.getAllByLabelText("More actions for LSD")).toHaveLength(2);
  expect(document.querySelector('[aria-live="assertive"]')).toHaveTextContent("LSD is already in Lysergamides. No changes made.");
});

it.each([
  ["Dissociative", "All"], ["Common", "Psychedelics"], ["General", "Psychedelics"],
])("places into %s, selects %s and continues keyboard navigation", async (destination, expectedView) => {
  const user = userEvent.setup();
  render(<Harness />);
  await user.click(tab("Psychedelics"));
  await user.click(button("Place DXM in the index"));
  const dialog = within(screen.getByRole("dialog"));
  expect(dialog.getByText(/An admin publishes approved changes/)).toBeVisible();
  const choice = dialog.getByRole("button", { name: new RegExp(destination) });
  choice.focus();
  await user.keyboard("{Enter}");
  await waitFor(() => expect(button("More actions for DXM")).toHaveFocus());
  expect(tab(expectedView)).toHaveAttribute("aria-selected", "true");
  await user.tab();
  expect(screen.getByRole("combobox", { name: `Add a substance to ${destination}` })).toHaveFocus();
  expect(screen.getByRole("region", { name: "History" })).toHaveTextContent(/Placed DXM in/);
});

it("identifies occupied lists, distinguishes visible entries and falls back to the collapsed card toggle", async () => {
  const user = userEvent.setup();
  render(<Harness />);
  expect(screen.getByText("3 entries, 1 visible")).toBeVisible();
  await user.click(button("Collapse Dissociative"));
  await user.click(screen.getAllByLabelText("More actions for LSD")[0]);
  await user.click(screen.getByRole("menuitem", { name: "Move to another list" }));
  expect(button(/Lysergamides.*Already here/)).toBeDisabled();
  expect(button(/Category list.*Nootropic/)).toBeEnabled();
  await user.click(button(/Category list.*Dissociative/));
  await waitFor(() => expect(button("Expand Dissociative")).toHaveFocus());
});

it.each(["proposal", "production"] as const)("keeps %s review separate from publishing and names the removal destination", async (destination) => {
  const user = userEvent.setup();
  render(<Harness destination={destination} />);
  const action = destination === "proposal" ? "Submit for review" : "Commit to production";
  expect(screen.getByText("No pending changes")).toBeVisible();
  expect(button(action)).toBeDisabled();
  await user.click(button("Move DMT up"));
  expect(screen.getByText("1 pending change")).toBeVisible();
  expect(screen.queryByText("Working changes")).toBeNull();
  expect(screen.getByText("In draft")).toBeVisible();
  await user.click(button("Review changes"));
  await waitFor(() => expect(screen.getByText("Working changes")).toHaveFocus());
  expect(requestCommit).not.toHaveBeenCalled();
  expect(screen.getByText("Reordered Psychedelic, Common")).toBeVisible();
  await user.click(button("Show the full diff"));
  await user.click(button("Download .diff"));
  expect(download).toHaveBeenCalledOnce();
  if (destination === "proposal") expect(document.body).not.toHaveTextContent(/commit/i);
  await user.click(button(action));
  expect(requestCommit).toHaveBeenCalledOnce();
  await user.click(button("Hide changes"));
  await user.click(button("Edit the Psychedelic category"));
  await user.click(screen.getByRole("menuitem", { name: "Remove category" }));
  expect(screen.getByRole("dialog")).toHaveTextContent(destination === "proposal" ? /An admin publishes/ : /commit to production/);
});

it("keeps both finder hits and explains the same count in the section view", async () => {
  const user = userEvent.setup();
  render(<Harness />);
  await user.click(tab("Dissociatives"));
  await user.keyboard("/lsd");
  const matches = within(screen.getByRole("list", { name: "Matches on the board" }));
  expect(matches.getAllByRole("button")).toHaveLength(2);
  await user.click(matches.getByRole("button", { name: /Lysergamides/ }));
  const list = within(screen.getByRole("list", { name: /Psychedelic, Lysergamides/ }));
  await waitFor(() => expect(list.getByLabelText("More actions for LSD")).toHaveFocus());
  await user.click(tab("Psychedelics"));
  expect(screen.getByText("3 entries, 1 visible")).toBeVisible();
});

it("keeps blocked, failure and conflict recovery visible before review", () => {
  const { rerender } = render(<Harness hasPendingChanges blockedReason="Unavailable" notice={{ type: "error", message: "Save failed" }} />);
  expect(screen.getByText(/Submit waits.*Unavailable/)).toBeVisible();
  expect(screen.getByRole("alert")).toHaveTextContent("Save failed");
  fireEvent.click(button("Move DMT up"));
  rerender(<Harness notice={{ type: "error", message: "code=EDIT_CONFLICT" }} />);
  expect(button("Load the latest layout")).toBeVisible();
});
