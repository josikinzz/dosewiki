// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { createEmptyArticle, createEmptyDosageRoute, createEmptyDurationRoute } from "@/data/schema";
import { DevShortcutsProvider, useDevShortcutList } from "@/features/dev/components";
import ArticleSectionEditor from "@/features/article/editing/ArticleSectionEditor.editor";
import { SubstanceEditorTab } from "./SubstanceEditorTab";

vi.setConfig({ testTimeout: 15_000 });

const fixtures = vi.hoisted(() => ({ role: "admin" }));
vi.mock("next-auth/react", () => ({ useSession: () => ({ data: { user: { role: fixtures.role, email: "editor@example.test" } } }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }), useSelectedLayoutSegments: () => [] }));
vi.mock("../../context/DevModeContext", () => ({
  useDevMode: () => ({
    articles,
    articleHydration: { failedSlugs: new Set(), isArticleHydrated: () => true, requestArticle: vi.fn() },
  }),
}));
vi.mock("@/features/article/components/ArticleLayout", () => ({
  ArticleLayout: () => <ArticleSectionEditor section="dosage" />,
}));

const articles = ["Alpha", "Beta"].map((title, index) => ({
  ...createEmptyArticle(), title, slug: title.toLowerCase(), id: index + 1, summary: "Published summary",
}));
const article = articles[0];
const emptyWork = { drafts: [], proposals: [] };
const savedWork = { ...emptyWork, drafts: [{ slug: "alpha", title: "Alpha", updatedAt: "2026-01-01" }] };
const snapshot = { article, baseHash: "public", draftVersion: 1, history: [], draft: null };
const draft = { article: { ...article, summary: "My draft" }, baseHash: "public", version: 1 };

function Shortcuts() {
  return <output data-testid="shortcuts">{useDevShortcutList().map(({ label }) => label).join(", ")}</output>;
}

function setup({ stacked = false, work = async () => Response.json(emptyWork), session = snapshot, initialSlug }: {
  stacked?: boolean;
  work?: () => Promise<Response>;
  session?: unknown;
  initialSlug?: string;
} = {}) {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: stacked && query === "(width < 64rem)", addEventListener() {}, removeEventListener() {},
  }));
  const request = vi.fn(async (url: string, init?: RequestInit) => {
    if (url === "/api/dev/my-work") return work();
    if (url.startsWith("/api/dev/article-lifecycle?") && !init?.method) return Response.json(session);
    throw new Error(`Unexpected request to ${url}`);
  });
  vi.stubGlobal("fetch", request);
  render(<DevShortcutsProvider><SubstanceEditorTab initialSlug={initialSlug} /><Shortcuts /></DevShortcutsProvider>);
  return request;
}

beforeEach(() => {
  fixtures.role = "admin";
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  HTMLElement.prototype.scrollIntoView = vi.fn();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.history.replaceState(null, "", "/");
});

it.each([[844, 390], [422, 195]])("keeps filtered results selectable at %i by %i CSS pixels", async (width, height) => {
  vi.stubGlobal("innerWidth", width);
  vi.stubGlobal("innerHeight", height);
  setup({ stacked: true });
  fireEvent.change(screen.getByRole("searchbox"), { target: { value: "alp" } });
  const list = screen.getByRole("listbox");
  expect(list.style.maxHeight).toMatch(/^clamp\(12rem,.*100dvh.*27rem.*640px\)$/);
  const [result] = within(list).getAllByRole("option");
  fireEvent.click(result);
  await waitFor(() => expect(screen.getByRole("heading", { name: "Editing Alpha" })).toHaveFocus());
  expect(await screen.findByTestId("substance-editor-pane")).toBeVisible();
});

it("browses without opening on stacked screens and returns to the active option on Back and close", async () => {
  setup({ stacked: true });
  const list = screen.getByRole("listbox");
  list.focus();
  fireEvent.keyDown(list, { key: "ArrowDown" });
  expect(list).toHaveFocus();
  expect(screen.queryByTestId("substance-editor-pane")).toBeNull();
  const option = within(list).getAllByRole("option")[0];
  expect(list).toHaveAttribute("aria-activedescendant", option.id);
  fireEvent.keyDown(list, { key: "Enter" });
  const heading = screen.getByRole("heading", { name: "Editing Alpha" });
  await waitFor(() => expect(heading).toHaveFocus());
  fireEvent.click(screen.getByRole("button", { name: "Back to list" }));
  await waitFor(() => expect(list).toHaveFocus());
  fireEvent.keyDown(list, { key: "Enter" });
  await waitFor(() => expect(heading).toHaveFocus());
  fireEvent.click(screen.getByRole("button", { name: "Close the article" }));
  await waitFor(() => expect(list).toHaveFocus());
  expect(list).toHaveAttribute("aria-activedescendant", option.id);
  expect(screen.queryByText("Editing, unsaved")).toBeNull();
});

it("keeps admin instructions neutral until desktop selection, then labels live saving and its exceptions", async () => {
  const request = setup();
  expect(screen.getByTestId("shortcuts")).not.toHaveTextContent(/save/i);
  expect(screen.getByText("Choose a substance to see how edits will be saved.")).toBeVisible();
  fireEvent.keyDown(screen.getByRole("listbox"), { key: "ArrowDown" });
  const pane = within(await screen.findByTestId("substance-editor-pane"));
  await waitFor(() => expect(screen.getByTestId("shortcuts")).toHaveTextContent(/Save live except doses, durations and interactions/));
  expect(pane.getByText(/Dose, duration and interaction changes wait for your review/)).toBeVisible();
  expect(pane.getAllByText("Editing live")).toHaveLength(2);
  expect(pane.queryByRole("button", { name: "Save draft" })).toBeNull();
  expect(request.mock.calls.some(([, init]) => init?.method === "POST")).toBe(false);
});

it.each([
  ["admin", draft, "Private draft", true],
  ["admin", { ...draft, revisionOf: "proposal-id" }, "Private draft · Admin review", false],
  ["editor", draft, "Private draft · Admin review", false],
] as const)("labels %s draft shortcuts and review destinations (case %#)", async (role, saved, label, canPublish) => {
  fixtures.role = role;
  const request = setup({ initialSlug: "alpha", session: { ...snapshot, draft: saved } });
  await waitFor(() => expect(screen.getByTestId("shortcuts")).toHaveTextContent("Save your private draft"));
  expect(screen.getAllByText(label).length).toBeGreaterThan(0);
  expect(screen.queryByText("Editing live")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: /^Review / }));
  const sheet = within(await screen.findByTestId("publish-sheet"));
  expect(!!sheet.queryByRole("button", { name: /^Publish/ })).toBe(canPublish);
  expect(sheet.getByRole("button", { name: /^Submit for review/ })).toBeVisible();
  expect(request.mock.calls.some(([, init]) => init?.method === "POST")).toBe(false);
});

it("withholds unknown counts through loading and failure, then confirms empty only after retry", async () => {
  let resolve!: (response: Response) => void;
  const work = vi.fn(async () => Response.json(emptyWork)).mockImplementationOnce(() => new Promise<Response>((done) => { resolve = done; }));
  setup({ work });
  fireEvent.click(screen.getByRole("button", { name: /Your work/ }));
  expect(screen.getByText("Loading your drafts and proposals")).toBeVisible();
  expect(screen.queryByText(/no saved drafts|0 of 2 shown|Any state \(0\)/i)).toBeNull();
  resolve(Response.json({}, { status: 503 }));
  expect(await screen.findByText("Your drafts and proposals could not be loaded.")).toBeVisible();
  expect(screen.queryByText(/no saved drafts|0 of 2 shown|Any state \(0\)/i)).toBeNull();
  expect(screen.getByRole("button", { name: "Back to Listed" })).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "Try again" }));
  expect(await screen.findByText("You have no saved drafts or open proposals.")).toBeVisible();
});

it("clears a review filter without leaving Your work and marks cached results stale on refresh failure", async () => {
  const work = vi.fn(async () => Response.json({}, { status: 503 })).mockResolvedValueOnce(Response.json(savedWork));
  const request = setup({ work, initialSlug: "alpha", session: { ...snapshot, draft } });
  fireEvent.click(await screen.findByRole("button", { name: /Your work, 1/ }));
  fireEvent.change(screen.getByLabelText("Review"), { target: { value: "completed" } });
  expect(screen.queryByText(/no saved drafts/i)).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Clear review filter" }));
  expect(screen.getByRole("button", { name: /Your work/ })).toHaveAttribute("aria-pressed", "true");
  request.mockResolvedValueOnce(Response.json({ ok: true, draftVersion: 2 }));
  fireEvent.click(screen.getByRole("button", { name: "Save draft" }));
  expect(await screen.findByText(/may be out of date/)).toBeVisible();
  expect(within(screen.getByRole("listbox")).getByText("Alpha")).toBeVisible();
  expect(screen.queryByText(/no saved drafts/i)).toBeNull();
});

it("returns from an overlap advisory to the right tier, clears the block, and retains the change note", async () => {
  fixtures.role = "editor";
  const source = structuredClone(article);
  source.dosage.routes = [createEmptyDosageRoute("First"), createEmptyDosageRoute("Second")];
  source.duration.routes = [createEmptyDurationRoute("First"), createEmptyDurationRoute("Second")];
  const ranges = source.dosage.routes[1].dose_ranges;
  ranges.light = { min: 1, max: 2, unit: "mg" };
  ranges.moderate = { min: 2, max: 4, unit: "mg" };
  const edited = structuredClone(source);
  edited.dosage.routes[1].dose_ranges.moderate.min = 1.5;
  const request = setup({ initialSlug: "alpha", session: { ...snapshot, article: source, draft: { ...draft, article: edited } } });
  fireEvent.click(await screen.findByRole("button", { name: /^Review / }));
  const note = await screen.findByLabelText("Change note");
  fireEvent.change(note, { target: { value: "Check source table" } });
  expect(screen.getByRole("button", { name: /^Submit for review/ })).toBeDisabled();
  fireEvent.click(screen.getByRole("button", { name: "Edit Second moderate" }));
  await waitFor(() => expect(document.activeElement).toHaveAttribute("name", "dosage.routes.1.dose_ranges.moderate"));
  const field = document.activeElement!;
  fireEvent.input(field, { target: { value: "2.5-4 mg" } });
  fireEvent.blur(field);
  fireEvent.click(screen.getByRole("button", { name: "Return to Review" }));
  expect(await screen.findByLabelText("Change note")).toHaveValue("Check source table");
  expect(screen.queryByText(/Check the two tiers/)).toBeNull();
  expect(screen.getByRole("button", { name: /^Submit for review/ })).toBeEnabled();
  expect(request.mock.calls.some(([, init]) => init?.method === "POST")).toBe(false);
});

it("keeps live-mode navigation honest about the private fallback and does not publish held changes", async () => {
  const source = structuredClone(article);
  source.dosage.routes = [createEmptyDosageRoute("First")];
  source.duration.routes = [createEmptyDurationRoute("First")];
  const request = setup({ initialSlug: "alpha", session: { ...snapshot, article: source } });
  await waitFor(() => expect(screen.getByTestId("shortcuts")).toHaveTextContent(/Save live/));
  fireEvent.click(screen.getByRole("button", { name: "Edit dosage and duration" }));
  const field = await screen.findByLabelText("Light");
  fireEvent.input(field, { target: { value: "1-2 mg" } });
  fireEvent.blur(field);
  fireEvent.click(screen.getByRole("button", { name: "Save" }));
  await screen.findByText(/Readers still see the published values/);
  fireEvent.click(screen.getByRole("button", { name: "Close the article" }));
  expect(await screen.findByText(/Changes already published stay live/)).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "Keep editing" }));
  expect(screen.getByTestId("substance-editor-pane")).toBeVisible();
  expect(request.mock.calls.some(([, init]) => init?.method === "POST")).toBe(false);
});

it("finds a duration after route pairing and the duplicate interaction in the new tier", async () => {
  const source = structuredClone(article);
  source.dosage.routes = [createEmptyDosageRoute("First"), createEmptyDosageRoute("Second")];
  source.duration.routes = [createEmptyDurationRoute("Second"), createEmptyDurationRoute("First")];
  source.duration.routes[0].stages.total_duration = { min: 1, max: 2, unit: "h" };
  source.interactions.dangerous = ["Other"];
  const edited = structuredClone(source);
  edited.duration.routes[0].stages.peak = { min: 1, max: 3, unit: "h" };
  edited.interactions.caution = ["Another", "Other"];
  setup({ initialSlug: "alpha", session: { ...snapshot, article: source, draft: { ...draft, article: edited } } });
  fireEvent.click(await screen.findByRole("button", { name: /^Review / }));
  fireEvent.click(await screen.findByRole("button", { name: "Edit Second peak" }));
  await waitFor(() => expect(document.activeElement).toHaveAttribute("name", "duration.routes.1.stages.peak"));
  fireEvent.click(screen.getByRole("button", { name: "Return to Review" }));
  fireEvent.click(await screen.findByRole("button", { name: "Find Other under Caution" }));
  await waitFor(() => expect(screen.getByRole("button", { name: "Edit caution entry 2" })).toHaveFocus());
});
