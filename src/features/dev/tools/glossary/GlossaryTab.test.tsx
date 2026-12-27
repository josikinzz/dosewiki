// @vitest-environment jsdom
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { GlossaryTab } from "./GlossaryTab";
import { TranslationProgress } from "./TranslationProgress";
import type { GlossaryList, GlossaryRow } from "./glossaryModel";

vi.setConfig({ testTimeout: 15_000 });

function term(name: string, target: string, unchecked = false, kind = "effect-name"): GlossaryRow {
  return {
    term: name, locale: "nl", target, kind, revision: `rev-${name}`,
    status: unchecked ? "approved" : "draft", source: "model",
    review_provenance: unchecked ? "legacy_unverified" : "unreviewed",
    approved_target: unchecked ? target : null, approved_details: null,
    updated_at: 1, reviewed_at: null, reviewed_by: null, retranslated_at: null,
    variants: [], usage_note: "", reference: "", label_only: false, match_case: "auto",
  };
}

const rows = [
  term("Time distortion", "Tijdsvervorming"), term("Perception", "Waarneming"),
  term("Elation", "Euforie", true), term("Drifting", "Drijven", true),
  term("Replication", "Replicatie", true, "replication"), term("Threshold", "Drempel", false, "enum:dose-tier"),
];
const data: GlossaryList = {
  ok: true, locale: "nl", rows, generatedAt: 1, promptVersion: "1", glosses: {}, families: {}, pending: [],
  segments: { total: 10, current: 9 },
  jobs: { total: 10, active: 0, completed: 4, exhausted: 1, completedWithRejections: 0, runId: "abc", requestedAt: 1, inFlight: 0, retrying: 0 },
  locales: [{ locale: "nl", draft: 3, approved: 3, live: true }, { locale: "de", draft: 0, approved: 0, live: false }],
};

const zero = { segments: 0, pages: 0 };
const estimate = () => Response.json({
  ok: true, locale: "nl", linked: true, total: zero,
  terms: Object.fromEntries(rows.map((row) => [row.term, zero])),
});
const impact = vi.fn<(url: URL) => Promise<Response>>();
const writes = vi.fn<(path: string, body: Record<string, unknown>) => Response>();
const feedback = vi.fn<() => Response>();

beforeEach(() => {
  window.history.replaceState(null, "", "/dev/glossary");
  impact.mockReset().mockImplementation(async () => estimate());
  feedback.mockReset().mockImplementation(() => Response.json({ feedback: [] }));
  writes.mockReset().mockImplementation(() => Response.json({ error: "Test write stopped" }, { status: 409 }));
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
    const parsed = new URL(url, window.location.href);
    if (init?.method === "POST") return writes(parsed.pathname, JSON.parse(String(init.body)));
    if (parsed.pathname.endsWith("/impact")) return impact(parsed);
    if (parsed.pathname.endsWith("/queue")) return feedback();
    if (parsed.pathname.endsWith("/translation-glossary")) return Response.json(data);
    if (parsed.pathname.endsWith("/history")) return Response.json({ history: [] });
    throw new Error(`Unexpected URL ${url}`);
  });
});

afterEach(() => { vi.unstubAllGlobals(); });

const button = (name: string | RegExp) => screen.getByRole("button", { name });
const edit = (name: string, value: string) => {
  const field = screen.getByLabelText(`Translation for ${name}`);
  fireEvent.change(field, { target: { value } });
  return field;
};

async function openEffects() {
  render(<GlossaryTab viewerRole="translator" />);
  fireEvent.click(await screen.findByRole("button", { name: /^Subjective Effect Index:/ }));
}

it.each(["Time distortion", "Elation"])("blocks empty %s by pointer and shortcut, and restores the saved wording", async (name) => {
  await openEffects();
  const field = edit(name, "   ");
  expect(field).toBeInvalid();
  expect(field).toHaveAccessibleDescription("Enter a translation or restore the saved wording.");
  expect(screen.getByText("Unsaved")).toBeVisible();
  const action = button("Save and approve");
  expect(action).toBeDisabled();
  fireEvent.click(action);
  for (const keys of [{ ctrlKey: true }, { metaKey: true }, {}]) fireEvent.keyDown(field, { key: "Enter", ...keys });
  fireEvent.click(button(`Term details for ${name}`));
  fireEvent.keyDown(screen.getByLabelText("Usage note"), { key: "Enter", metaKey: true });
  expect(writes).not.toHaveBeenCalled();
  fireEvent.click(button(`Restore saved wording for ${name}`));
  expect(field).toHaveValue(rows.find((row) => row.term === name)?.target);
  expect(field).toHaveFocus();
  expect(field).toBeValid();
  expect(screen.queryByText("Unsaved")).toBeNull();
  expect(within(screen.getByRole("group", { name: `Actions for ${name}` })).getByRole("button", { name: name === "Elation" ? "Confirm" : "Approve" })).toBeEnabled();
});

it("saves visible wording before approving its new revision and ignores composition", async () => {
  await openEffects();
  const field = edit("Time distortion", "Andere tekst");
  fireEvent.keyDown(field, { key: "Enter", ctrlKey: true, isComposing: true });
  expect(writes).not.toHaveBeenCalled();
  const saved = { ...rows[0], target: "Andere tekst", revision: "updated" };
  writes.mockReturnValueOnce(Response.json({ row: saved, rows: [saved], pending: [] }));
  fireEvent.keyDown(field, { key: "Enter", ctrlKey: true });
  await waitFor(() => expect(writes).toHaveBeenCalledTimes(2));
  expect(writes).toHaveBeenNthCalledWith(1, expect.stringMatching(/\/edit$/), expect.objectContaining({ target: saved.target, expectedRevision: rows[0].revision }));
  expect(writes).toHaveBeenNthCalledWith(2, expect.stringMatching(/\/approve$/), expect.objectContaining({ expectedRevisions: { [saved.term]: "updated" } }));
});

it.each([
  ["Approve", "Time distortion", "Perception", "unreviewed", "approve"],
  ["Confirm", "Elation", "Drifting", "live, never checked", "confirm"],
])("excludes unsaved rows from %s counts, preview and write", async (action, first, second, state, endpoint) => {
  await openEffects();
  edit(first, "Vervanging");
  edit(second, "");
  expect(button(new RegExp(`^${action} 0 ${state}`))).toBeDisabled();
  fireEvent.click(button(`Restore saved wording for ${second}`));
  fireEvent.click(button(new RegExp(`^${action} 1 ${state}`)));
  const dialog = within(await screen.findByRole("dialog"));
  expect(dialog.getByText(/Excluded from bulk review/)).toHaveTextContent(first);
  expect(dialog.queryByText(rows.find((row) => row.term === first)!.target)).toBeNull();
  expect(dialog.getByText(second)).toBeVisible();
  if (action === "Approve") expect(impact.mock.calls[impact.mock.calls.length - 1][0].searchParams.getAll("term")).toEqual([second]);
  fireEvent.click(dialog.getByRole("button", { name: `${action} Subjective Effect Index` }));
  await waitFor(() => expect(writes).toHaveBeenCalledWith(`/api/dev/translation-glossary/${endpoint}`, expect.objectContaining({
    terms: [second], expectedRevisions: { [second]: `rev-${second}` },
  })));
});

it("abandons a stale bulk estimate when the reviewer edits a term mid-request", async () => {
  await openEffects();
  let finish!: (response: Response) => void;
  impact.mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }));
  fireEvent.click(button(/^Approve all 2/));
  edit("Perception", "Nieuw");
  await act(async () => { finish(estimate()); });
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(screen.getByText(/Wording changed during the preview/)).toBeVisible();
  expect(writes).not.toHaveBeenCalled();
});

it("shows one unavailable estimate, retains edits on retry and distinguishes loading from zero", async () => {
  impact.mockRejectedValueOnce(new Error("Offline"));
  await openEffects();
  const field = edit("Time distortion", "Nieuw");
  expect(await screen.findByText(/Couldn’t estimate which paragraphs/)).toBeVisible();
  let finish!: (response: Response) => void;
  impact.mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }));
  fireEvent.click(button("Retry"));
  expect(screen.getByText(/Estimating which paragraphs/)).toBeVisible();
  expect(impact.mock.calls[1][0].search).toBe("?locale=nl");
  await act(async () => { finish(estimate()); });
  expect(screen.getAllByText(/Approving retranslates no stored paragraphs/)).toHaveLength(2);
  expect(field).toHaveValue("Nieuw");
  expect(screen.queryByText(/Couldn’t estimate/)).toBeNull();
});

it("handles incomplete estimates without claiming zero in the bulk preview", async () => {
  impact.mockImplementation(async () => Response.json({ locale: "nl", linked: true, total: zero, terms: {} }));
  await openEffects();
  expect(await screen.findByText(/Couldn’t estimate/)).toBeVisible();
  fireEvent.click(button(/^Approve all 2/));
  expect(await screen.findByText(/retranslation could not be estimated/)).toBeVisible();
});

it("keeps search focus and collapses mobile navigation to matching categories only", async () => {
  render(<GlossaryTab viewerRole="translator" />);
  const search = await screen.findByRole("searchbox");
  search.focus();
  fireEvent.change(search, { target: { value: "Perception" } });
  expect(search).toHaveFocus();
  expect(screen.getByText(/1 matching term/)).toBeVisible();
  const toggle = button("Matching categories (1)");
  expect(toggle).toHaveAttribute("aria-expanded", "false");
  const categories = screen.getByRole("list", { name: "Glossary categories" });
  expect(categories).toHaveClass("max-lg:hidden");
  expect(within(categories).getAllByRole("button")).toHaveLength(1);
  fireEvent.click(toggle);
  expect(categories).not.toHaveClass("max-lg:hidden");
  expect(button(/Subjective Effect Index: 1 shown/)).toHaveAttribute("aria-controls", "glossary-terms-pane-effects");
  expect(screen.getByLabelText("Translation for Perception")).toBeVisible();
  fireEvent.keyDown(search, { key: "Escape" });
  expect(search).toHaveValue("");
  expect(within(categories).getAllByRole("button")).toHaveLength(3);
});

it("continues within the chosen status, skips empty groups and offers other statuses at the end", async () => {
  render(<GlossaryTab viewerRole="translator" />);
  fireEvent.click(await screen.findByRole("button", { name: /^Unreviewed/ }));
  expect(screen.getByText("Next: Subjective Effect Index, 2 unreviewed")).toBeVisible();
  expect(button(/Subjective Effect Index: 2 shown/)).toHaveAccessibleName(/2 live, never checked/);
  fireEvent.click(button("Continue reviewing"));
  expect(screen.getByLabelText("Translation for Time distortion")).toHaveFocus();
  const approved = rows.map((row) => ({ ...row, status: "approved", review_provenance: "human_review" }));
  writes.mockReturnValueOnce(Response.json({ approved: rows.slice(0, 2).map((row) => row.term), rows: approved.slice(0, 2), pending: [] }));
  fireEvent.click(button(/^Approve all 2/));
  fireEvent.click(await screen.findByRole("button", { name: "Approve Subjective Effect Index" }));
  fireEvent.click(await screen.findByRole("button", { name: /Continue with Article labels and scales/ }));
  expect(screen.getByLabelText("Translation for Threshold")).toHaveFocus();
  writes.mockReturnValueOnce(Response.json({ approved: ["Threshold"], rows: approved.slice(-1), pending: [] }));
  fireEvent.click(button("Approve"));
  const summary = within(screen.getByTestId("glossary-summary"));
  fireEvent.click(await summary.findByRole("button", { name: "Review other statuses" }));
  expect(screen.getByLabelText("Translation for Elation")).toHaveFocus();
  expect(button("All")).toHaveAttribute("aria-pressed", "true");
  fireEvent.click(button(/^Live, never checked/));
  expect(screen.getByText("Next: Subjective Effect Index, 2 live, never checked")).toBeVisible();
});

it("separates live status and unloaded counts from zero", async () => {
  render(<GlossaryTab viewerRole="translator" />);
  expect(await screen.findByRole("tab", { name: /Suggestions, 0 waiting/ })).toHaveTextContent("0");
  expect(screen.getByRole("tab", { name: /Waiting, count not loaded/ })).toHaveTextContent("–");
  expect(screen.getByText("Live on the site").closest("option")).toBeNull();
});

it("marks failed suggestion reads as unavailable", async () => {
  feedback.mockReturnValueOnce(Response.json({}, { status: 503 }));
  render(<GlossaryTab viewerRole="translator" />);
  expect(await screen.findByRole("tab", { name: /Suggestions, count unavailable/ })).toHaveTextContent("!");
});

it("does not call an inactive run with remaining pages complete", () => {
  const refresh = vi.fn();
  render(<TranslationProgress data={data} starting={false} error={null} onRefresh={refresh} />);
  expect(screen.getByText("Run status uncertain")).toBeVisible();
  fireEvent.click(button("Refresh progress"));
  expect(refresh).toHaveBeenCalledOnce();
});

it("keeps edited details out of bulk review when only the wording is restored", async () => {
  await openEffects();
  fireEvent.click(button("Term details for Time distortion"));
  const note = screen.getByLabelText("Usage note");
  fireEvent.change(note, { target: { value: "Alleen als zelfstandig naamwoord" } });
  edit("Time distortion", "");
  fireEvent.click(button("Restore saved wording for Time distortion"));
  expect(note).toHaveValue("Alleen als zelfstandig naamwoord");
  expect(button(/^Approve 1 unreviewed/)).toBeEnabled();
  expect(button("Save and approve")).toBeEnabled();
  fireEvent.change(note, { target: { value: "" } });
  expect(button(/^Approve all 2 unreviewed/)).toBeEnabled();
});

it("keeps newer revision estimates when a previous request finishes late", async () => {
  let finish!: (response: Response) => void;
  impact.mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }));
  await openEffects();
  const field = edit("Time distortion", "Nieuw");
  const saved = { ...rows[0], target: "Nieuw", revision: "new" };
  writes.mockReturnValueOnce(Response.json({ row: saved, rows: [saved], pending: [] }));
  expect(impact).toHaveBeenCalledTimes(1);
  await act(async () => {
    fireEvent.keyDown(field, { key: "Enter" });
  });
  expect(impact).toHaveBeenCalledTimes(2);
  expect(screen.getAllByText(/Approving retranslates no stored paragraphs/).length).toBeGreaterThan(0);
  await act(async () => { finish(Response.json({}, { status: 500 })); });
  expect(screen.queryByText(/Couldn’t estimate/)).toBeNull();
  expect(field).toHaveValue("Nieuw");
});

it("shows only one retry across search groups and keeps history available", async () => {
  impact.mockRejectedValueOnce(new Error("Offline"));
  render(<GlossaryTab viewerRole="translator" />);
  const search = await screen.findByRole("searchbox");
  fireEvent.change(search, { target: { value: "e" } });
  expect(await screen.findByText(/Couldn’t estimate/)).toBeVisible();
  expect(screen.getAllByRole("button", { name: "Retry" })).toHaveLength(1);
  expect(screen.getByLabelText("Translation for Threshold")).toBeVisible();
  const history = button("History for Perception");
  fireEvent.click(history);
  expect(history).toHaveAttribute("aria-expanded", "true");
  expect(await screen.findByText(/No recorded review history/)).toBeVisible();
  fireEvent.click(button("Clear search"));
  expect(search).toHaveValue("");
  expect(search).toHaveFocus();
});
