// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MyReportsTab } from "./MyReportsTab";

vi.setConfig({ testTimeout: 15_000 });

const mine = "/api/dev/trip-reports/mine";
const history = mine + "/submissions";
const record = "/api/dev/trip-reports/record";
const report = { id: "one", slug: "night-drive", title: "Night drive home", createdAt: 1700000000000 };
const second = { ...report, id: "two", slug: "morning", title: "The next morning" };
const submission = {
  id: "first", title: report.title, submitted_at: "2026-01-02T12:00:00Z", status: "published", report_slug: report.slug,
};
const fields = {
  title: report.title, tags: ["original"], subject: { name: "Private name" }, substances: [{ name: "Private detail" }],
  introduction: "Intro", onset: [{ time: "T+0:15", description: "First" }], peak: [{ description: "Middle" }],
  offset: [{ description: "Later" }], conclusion: "End",
};
const original = { ...report, fields, revision: "v1" };

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function renderReports(overrides: Record<string, unknown> = {}) {
  const user = userEvent.setup();
  const responses: Record<string, unknown> = {
    [mine]: { reports: [report] },
    [history]: { submissions: [submission] },
    [record + "?id=one"]: { report: original },
    ...overrides,
  };
  const fetch = vi.fn(async (url: string) => {
    if (!(url in responses)) throw new Error("Unexpected request " + url);
    const body = responses[url];
    return body instanceof Response ? body : Response.json(body);
  });
  vi.stubGlobal("fetch", fetch);
  render(<MyReportsTab />);
  return { user, fetch, responses };
}

async function openEditor(user: ReturnType<typeof userEvent.setup>) {
  const editor = await screen.findByRole("region", { name: "Editor" });
  const scroll = vi.fn();
  editor.scrollIntoView = scroll;
  await user.click(await screen.findByRole("button", { name: "Edit your report" }));
  const heading = await screen.findByRole("heading", { name: "Editing Night drive home" });
  expect(heading).toHaveFocus();
  return { heading, scroll };
}

describe("My reports", () => {
  it("retries both failed reads and offers the first submission only after valid empty results", async () => {
    const { user, responses } = renderReports({ [mine]: {}, [history]: new Response("unreadable") });
    expect(await screen.findByText("Could not load your reports")).toBeVisible();
    expect(await screen.findByText("Could not load your submissions")).toBeVisible();
    expect(screen.queryByText(/No reports yet|No submissions|Submit a trip report/)).toBeNull();
    responses[mine] = { reports: [] };
    responses[history] = { submissions: [] };
    const [retryReports, retrySubmissions] = screen.getAllByRole("button", { name: "Try again" });
    await user.click(retryReports);
    expect(await screen.findByText("No reports yet")).toBeVisible();
    expect(screen.getByText(/An admin connects your published report/)).toBeVisible();
    await user.click(retrySubmissions);
    expect(await screen.findByText("No submissions.")).toBeVisible();
    expect(screen.getByRole("link", { name: "Submit a trip report" })).toHaveAttribute("href", "/reports/submit");
    expect(screen.getAllByRole("heading")[0]).toHaveTextContent("Submissions");
  });

  it("counts the full history and keeps the general and revision links distinct", async () => {
    const submissions = ["new", "reviewing", "accepted", "published", "rejected", "rejected"].map((status, i) => ({
      id: String(i), status, title: "Report " + i, submitted_at: submission.submitted_at,
      public_reason: status === "rejected" ? "Needs detail" : undefined,
    }));
    renderReports({ [history]: { submissions } });
    expect(await screen.findByText("2 in review · 1 accepted · 1 published · 2 rejected")).toBeVisible();
    expect(screen.getByText("Accepted")).toBeVisible();
    expect(screen.getByRole("link", { name: "Submit a trip report" })).toHaveAttribute("href", "/reports/submit");
    const rejected = within(screen.getByRole("article", { name: "Report 4" }));
    expect(rejected.getByText("Needs detail")).toBeVisible();
    expect(rejected.getByRole("link", { name: "Submit a revised report" })).toHaveAttribute("href", "/reports/submit");
  });

  it("protects every editable section, then discards in place without a write", async () => {
    const { user, fetch } = renderReports();
    await openEditor(user);
    const changes = [
      ["Title", fields.title], ["Introduction", fields.introduction], ["Onset entry 1 text", "First"],
      ["Peak entry 1 text", "Middle"], ["Offset entry 1 text", "Later"], ["Conclusion", fields.conclusion],
    ];
    for (const [label, value] of changes) {
      fireEvent.change(screen.getByLabelText(label), { target: { value: "Edited " + value } });
    }
    await user.type(screen.getByLabelText("Add tag"), "extra{Enter}pending");
    const discard = screen.getByRole("button", { name: "Discard edits" });
    await user.click(discard);
    const keep = screen.getByRole("button", { name: "Keep editing" });
    expect(keep).toHaveFocus();
    await user.click(keep);
    for (const [label, value] of changes) expect(screen.getByLabelText(label)).toHaveValue("Edited " + value);
    expect(screen.getByLabelText("Remove tag extra")).toBeVisible();
    expect(screen.getByLabelText("Add tag")).toHaveValue("pending");
    await user.click(discard);
    await user.click(screen.getByRole("button", { name: "Discard changes" }));
    for (const [label, value] of changes) expect(screen.getByLabelText(label)).toHaveValue(value);
    expect(screen.queryByLabelText("Remove tag extra")).toBeNull();
    expect(screen.getByLabelText("Remove tag original")).toBeVisible();
    expect(screen.getByLabelText("Add tag")).toHaveValue("");
    expect(screen.getByRole("button", { name: "Publish changes" })).toBeDisabled();
    expect(fetch).toHaveBeenCalledTimes(3);
  });

  it("returns to the open draft from either list and guards switching reports", async () => {
    const { user, fetch } = renderReports({ [mine]: { reports: [report, second] } });
    const { heading, scroll } = await openEditor(user);
    expect(screen.getByText("1 published")).toBeVisible();
    expect(scroll).toHaveBeenCalledWith({ block: "start", behavior: "smooth" });
    vi.stubGlobal("matchMedia", (query: string) => ({ matches: query.includes("prefers-reduced-motion") }));
    await user.type(screen.getByLabelText("Title"), "!");
    for (const name of ["Edit your report", /Night drive home/]) {
      scroll.mockClear();
      await user.click(screen.getByRole("button", { name }));
      expect(heading).toHaveFocus();
      expect(scroll).toHaveBeenCalledWith({ block: "start", behavior: "auto" });
      expect(screen.getByLabelText("Title")).toHaveValue(report.title + "!");
    }
    await user.click(screen.getByRole("button", { name: /The next morning/ }));
    await user.click(screen.getByRole("button", { name: "Keep editing" }));
    expect(screen.getByLabelText("Title")).toHaveValue(report.title + "!");
    expect(fetch).toHaveBeenCalledTimes(3);
  });

  it("checks before switching from submissions and keeps keyboard publishing behind confirmation", async () => {
    const { user, fetch } = renderReports({
      [mine]: { reports: [report, second] },
      [history]: { submissions: [{ ...submission, title: second.title, report_slug: second.slug }] },
      [record + "?id=two"]: { report: { ...second, fields: { ...fields, title: second.title }, revision: "v2" } },
    });
    const pane = await screen.findByRole("region", { name: "Editor" });
    pane.scrollIntoView = vi.fn();
    await user.click(screen.getByRole("button", { name: /Night drive home/ }));
    await user.type(await screen.findByLabelText("Introduction"), "!");
    await user.keyboard("{Control>}s{/Control}");
    expect(screen.getByText(/You changed the introduction/)).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    await user.click(screen.getByRole("button", { name: "Edit your report" }));
    expect(screen.getByRole("button", { name: "Keep editing" })).toHaveFocus();
    expect(fetch).toHaveBeenCalledTimes(3);
    await user.click(screen.getByRole("button", { name: "Discard changes" }));
    expect(await screen.findByRole("heading", { name: "Editing The next morning" })).toHaveFocus();
    expect(fetch).toHaveBeenCalledTimes(4);
  });

  it("confirms publication, copies the current draft on conflict and still guards reloading", async () => {
    const { user, fetch } = renderReports({
      [record]: Response.json({ error: "This report changed since it was opened." }, { status: 409 }),
    });
    const copy = vi.spyOn(navigator.clipboard, "writeText").mockRejectedValueOnce(new Error("Denied")).mockResolvedValue(undefined);
    await openEditor(user);
    await user.type(screen.getByLabelText("Title"), "!");
    await user.click(screen.getByRole("button", { name: "Publish changes" }));
    const dialog = within(screen.getByRole("dialog", { name: "Publish to /reports/night-drive?" }));
    expect(dialog.getByText(/You changed the title/)).toBeVisible();
    expect(fetch).toHaveBeenCalledTimes(3);
    await user.click(dialog.getByRole("button", { name: "Save and publish" }));
    const copyButton = await screen.findByRole("button", { name: "Copy my edits" });
    await user.click(copyButton);
    expect(await screen.findByText(/Could not copy/)).toBeVisible();
    await user.type(screen.getByLabelText("Conclusion"), " revised");
    await user.click(copyButton);
    expect(await screen.findByText("Edits copied.")).toBeVisible();
    const text = copy.mock.lastCall?.[0];
    for (const value of ["Night drive home!", "original", "Intro", "T+0:15 First", "Middle", "Later", "End revised"]) {
      expect(text).toContain(value);
    }
    expect(text).not.toContain("Private");
    await user.click(screen.getByRole("button", { name: "Load the latest version" }));
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.getByLabelText("Conclusion")).toHaveValue("End revised"));
    expect(fetch).toHaveBeenCalledTimes(4);
  });
});
