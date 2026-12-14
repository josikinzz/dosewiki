// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { getCopyBlockDefault } from "@/data/content/copyBlocks";
import { CopyStudioTab } from "./CopyStudioTab";
import { copyPlacement } from "./copyPlacements";
import type { CopyBlockRow } from "./copyStudioUtils";

vi.setConfig({ testTimeout: 15_000 });

const hero = "home-hero-tagline";
const twin = "home-hero-tagline-effect-index";
const footer = "footer-tagline";
const button = (name: string) => screen.getByRole("button", { name });
const list = () => screen.getByRole("listbox", { name: "Copy blocks" });
const field = () => screen.findByRole("textbox", { name: "Copy" });

function studio({
  key,
  width = 1440,
  height = 900,
  stored = [],
  proposals = () => Response.json({ proposals: [] }),
}: {
  key?: string;
  width?: number;
  height?: number;
  stored?: CopyBlockRow[];
  proposals?: () => Response;
} = {}) {
  window.history.replaceState(null, "", "/dev/copy-studio" + (key ? "/" + key : ""));
  vi.stubGlobal("innerWidth", width);
  vi.stubGlobal("innerHeight", height);
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: query === "(min-width: 1024px)" && width >= 1024,
    addEventListener() {}, removeEventListener() {},
  }));
  vi.stubGlobal("ResizeObserver", class {
    observe() {}
    unobserve() {}
    disconnect() {}
  });
  const requests = vi.fn(async (url: string, init?: RequestInit) => {
    if (init?.method && init.method !== "GET") throw new Error("Unexpected write");
    if (url === "/api/editor/copy-blocks") {
      return Response.json(stored.map(({ key, label, kind, group }) => ({ key, label, kind, group })));
    }
    if (url === "/api/dev/proposals") return proposals();
    if (url.startsWith("/api/dev/copy-block?")) {
      const selected = new URL(url, window.location.href).searchParams.get("key");
      return Response.json({ document: stored.find((row) => row.key === selected) ?? null, revision: 1 });
    }
    throw new Error(url);
  });
  vi.stubGlobal("fetch", requests);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  const user = userEvent.setup();
  render(
    <QueryClientProvider client={client}>
      <CopyStudioTab initialKey={key} canApprove={false} />
    </QueryClientProvider>,
  );
  return { user, requests };
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.history.replaceState(null, "", "/");
});

describe("Copy Studio selection and recovery", () => {
  it.each([[844, 390], [1440, 900]])("browses, searches, opens and returns at %i × %i", async (width, height) => {
    const { user } = studio({ width, height });
    expect(list().style.maxHeight).toMatch(/^clamp\(12rem,/);
    expect(within(list()).getAllByRole("option").length).toBeGreaterThanOrEqual(3);
    if (width < 1024) expect(screen.queryByTestId("copy-block-pane")).toBeNull();
    else expect(await field()).toHaveValue(getCopyBlockDefault(hero)?.body);
    const search = screen.getByRole("searchbox");
    fireEvent.change(search, { target: { value: "FORMALISED documentation" } });
    const hit = within(list()).getByRole("option", { name: /footer-tagline-effect-index/ });
    expect(hit).toHaveTextContent("Site / Footer");
    expect(hit).toHaveTextContent("Effect Index");
    expect(hit.querySelector("mark")).toHaveTextContent("Formalised documentation");
    await user.click(hit);
    expect(await field()).toHaveValue(getCopyBlockDefault(footer + "-effect-index")?.body);
    expect(screen.getByRole("heading", { name: /Editing Footer tagline/ })).toHaveFocus();
    await user.click(button("Back to list"));
    expect(list()).toHaveFocus();
    expect(search).toHaveValue("FORMALISED documentation");
    expect(hit).toHaveAttribute("aria-selected", "true");
  });

  it("preserves a missing key and never selects, reads or submits a substitute", async () => {
    const key = "no-such-copy-slot";
    const { user, requests } = studio({ key });
    await screen.findByText("Copy block not found");
    expect(window.location.pathname).toBe("/dev/copy-studio/" + key);
    expect(within(list()).queryByRole("option", { selected: true })).toBeNull();
    expect(screen.queryByTestId("copy-block-pane")).toBeNull();
    await user.keyboard("{Control>}s{/Control}");
    await user.click(button("Search for this key"));
    expect(screen.getByRole("searchbox")).toHaveValue(key);
    await waitFor(() => expect(screen.getByRole("searchbox")).toHaveFocus());
    expect(screen.getAllByText(/No block matches/)).toHaveLength(1);
    await user.click(button("Clear the search"));
    await user.click(screen.getByRole("button", { name: /^Docs/ }));
    expect(screen.queryByTestId("copy-block-pane")).toBeNull();
    expect(window.location.pathname).toBe("/dev/copy-studio/" + key);
    await user.click(screen.getByRole("button", { name: /^Site/ }));
    await user.click(button("Browse blocks"));
    expect(window.location.pathname).toBe("/dev/copy-studio");
    expect(screen.queryByTestId("copy-block-pane")).toBeNull();
    expect(requests.mock.calls.map(([url]) => url).sort()).toEqual(["/api/dev/proposals", "/api/editor/copy-blocks"]);
    await user.click(within(list()).getAllByRole("option")[0]);
    expect(await field()).toHaveValue(getCopyBlockDefault(hero)?.body);
  });

  it("focuses valid deep links and distinguishes the two home placements", async () => {
    const { user } = studio({ key: hero });
    await field();
    expect(screen.getByRole("heading", { name: /Editing Hero tagline/ })).toHaveFocus();
    expect(screen.getByRole("link", { name: /dose.wiki home/ })).toHaveAttribute("href", "https://dose.wiki/");
    expect(screen.getByText(/hero tagline, page metadata and social previews/)).toBeVisible();
    await user.click(button("Open the Effect Index wording"));
    expect(await field()).toHaveValue(getCopyBlockDefault(twin)?.body);
    expect(screen.getByRole("link", { name: /Effect Index home/ })).toHaveAttribute("href", "https://effectindex.com/");
    expect(screen.queryByText(/hero tagline, page metadata/)).toBeNull();
    expect(copyPlacement("dosage-panel-disclaimer")?.label).toBe("Substance articles");
    expect(copyPlacement("docs-how-unknown")).toBeNull();
  });

  it("keeps arrows in the list, enters on Enter and guards a dirty draft on return", async () => {
    const { user } = studio();
    await field();
    list().focus();
    await user.keyboard("{ArrowDown}{ArrowDown}");
    expect(list()).toHaveFocus();
    expect(within(list()).getByRole("option", { selected: true })).toHaveTextContent("home-construction-title");
    await user.keyboard("{Enter}");
    expect(screen.getByRole("heading", { name: /Editing Under-construction banner title/ })).toHaveFocus();
    await user.type(await field(), " draft");
    await user.click(button("Back to list"));
    await user.keyboard("{ArrowDown}");
    await user.click(button("Keep editing"));
    expect(await field()).toHaveValue(getCopyBlockDefault("home-construction-title")?.body + " draft");
    expect(within(list()).getByRole("option", { selected: true })).toHaveTextContent("home-construction-title");
    await waitFor(() => expect(list()).toHaveFocus());
    await user.keyboard("{ArrowDown}");
    await user.click(button("Discard changes"));
    await waitFor(() => expect(list()).toHaveFocus());
    expect(within(list()).getByRole("option", { selected: true })).toHaveTextContent("home-construction-subtitle");
  });
});

describe("Copy Studio drafts", () => {
  it("confirms a dirty reset even when the live text is the default", async () => {
    const { user } = studio({ key: footer });
    const copy = await field();
    await user.type(copy, " draft");
    const reset = button("Load default into draft");
    expect(reset).toHaveAccessibleDescription("Replaces the draft only. An admin must approve your proposal before it goes live.");
    await user.click(reset);
    expect(screen.getByRole("dialog")).toHaveTextContent("Footer tagline");
    await user.click(button("Keep editing"));
    expect(copy).toHaveValue(getCopyBlockDefault(footer)?.body + " draft");
    await user.click(reset);
    await user.click(button("Replace draft"));
    expect(copy).toHaveValue(getCopyBlockDefault(footer)?.body);
    expect(button("Submit for review")).toBeDisabled();
  });

  it("labels a default excerpt for catalogue-only rows and loads it in one click for a clean draft", async () => {
    const stored: CopyBlockRow[] = [{ key: footer, label: "Footer tagline", group: "Footer", kind: "plain", body: "Live footer" }];
    const { user } = studio({ key: footer, stored });
    expect(await field()).toHaveValue("Live footer");
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "first-person experiences" } });
    const hit = within(list()).getByRole("option", { name: /footer-tagline/ });
    expect(hit).toHaveTextContent(/Default wording · …/);
    expect(hit.querySelector("mark")).toHaveTextContent("first-person experiences");
    await user.click(button("Load default into draft"));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(await field()).toHaveValue(getCopyBlockDefault(footer)?.body);
    await user.click(button("Discard edits"));
    expect(await field()).toHaveValue("Live footer");
  });

  it("surfaces failed proposal checks and retries without replacing edits", async () => {
    let failed = true;
    const { user } = studio({ key: hero, proposals: () => failed ? Response.json({}, { status: 503 }) :
      Response.json({ proposals: [{ _id: "abcdef", status: "submitted", targets: [{ kind: "copyBlock", key: hero }] }] }) });
    await user.type(await field(), " draft");
    expect(screen.getByRole("alert")).toHaveTextContent("Couldn’t check pending proposals.");
    failed = false;
    await user.click(button("Retry proposal check"));
    await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
    expect(screen.getByRole("link", { name: "Open in Change Review" })).toBeVisible();
    expect(await field()).toHaveValue(getCopyBlockDefault(hero)?.body + " draft");
  });
});
