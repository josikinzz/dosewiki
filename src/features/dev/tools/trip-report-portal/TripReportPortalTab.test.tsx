// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { UnsavedWorkProvider, useUnsavedWorkRegistry } from "@/features/dev/components";
import type { TripReportSubmissionRow } from "@/features/reports/submissions/tripReportSubmissions";
import { TripReportPortalTab } from "./TripReportPortalTab";

vi.setConfig({ testTimeout: 15_000 });

vi.mock("@/features/dev/pages/DevRailBadgeFreshness", () => ({ DevRailBadgeFreshness: () => null }));
vi.mock("@/features/dev/pages/useDevRailBadges", () => ({ invalidateDevRailBadge: vi.fn() }));
vi.mock("@/features/dev/pages/DevCommandPalette", () => ({ useModifierKeyLabel: () => "Ctrl S" }));

const originalScroll = HTMLElement.prototype.scrollIntoView;

afterEach(() => {
  HTMLElement.prototype.scrollIntoView = originalScroll;
  cleanup();
  vi.unstubAllGlobals();
});

function Exit() {
  const registry = useUnsavedWorkRegistry();
  return <button onClick={() => registry.confirmExit(() => {}, "tab", { tab: "trip-report-submissions" })}>Leave tool</button>;
}

function submission(id: string, status: TripReportSubmissionRow["status"], name = "Writer"): TripReportSubmissionRow {
  const title = `Report ${id}`;
  return {
    id, title, status, schema_version: 1, author_name: name,
    created_at: "2026-06-01T00:00:00Z", updated_at: "2026-06-01T00:00:00Z",
    publish_consent: true, age_confirmed: true, may_contact: false, honeypot_triggered: false,
    substance_names: ["Example"],
    report: {
      title, subject: { name }, substances: [{ name: "Example" }], tags: [],
      introduction: "Opening words", onset: [], peak: [], offset: [],
    },
  };
}

const button = (name: string) => screen.getByRole("button", { name });
const dialogButton = (name: string) => within(screen.getByRole("dialog")).getByRole("button", { name });
const note = () => screen.getByRole("textbox", { name: "Decision note" });

async function portal(rows: TripReportSubmissionRow[], live = false) {
  HTMLElement.prototype.scrollIntoView = vi.fn();
  vi.stubGlobal("ResizeObserver", class {
    observe() {}
    unobserve() {}
    disconnect() {}
  });
  vi.stubGlobal("matchMedia", (query: string) => ({ matches: query.includes("reduced-motion") }));
  const user = userEvent.setup();
  const reports = live ? [{ ...rows[0].report, id: "live", slug: "example", createdAt: 1 }] : [];
  const contributors = [{ key: "lake", displayName: "Halcyon" }, { key: "dawn", displayName: "Dawn" }];
  const writes: { path: string; body: Record<string, unknown> }[] = [];
  const reply = vi.fn<() => Response | undefined>();
  vi.stubGlobal("fetch", async (path: string, init?: RequestInit) => {
    if (path === "/api/dev/trip-reports") return Response.json({ reports, contributors });
    if (path.endsWith("?scope=portal")) return Response.json({ needsReview: rows, history: [] });
    if (path.endsWith("/record?id=live")) return Response.json({ report: { fields: rows[0].report, revision: "one" } });
    const row = rows.find((entry) => path.endsWith(`?id=${entry.id}`) || path.includes(`/${entry.id}/`));
    if (!row) throw new Error(`Unexpected request ${path}`);
    if (!init?.body) return Response.json({ submission: row });
    const body = JSON.parse(String(init.body));
    writes.push({ path, body });
    const override = reply();
    if (override) return override;
    if (path.endsWith("/status")) row.status = body.status;
    if (body.publish) row.status = "exported";
    return Response.json({
      submission: row,
      payload: { ...row.report, subject: { ...row.report.subject, profile_key: body.profile_key }, slug: "example" },
    });
  });
  render(<UnsavedWorkProvider><TripReportPortalTab /><Exit /></UnsavedWorkProvider>);
  if (rows.length && !live) {
    await user.click(await screen.findByRole("option", { name: new RegExp(rows[0].title) }));
    await screen.findByLabelText("Decision note");
  }
  return { user, writes, reply };
}

describe("Trip report review", () => {
  it("guards a private note on close, keyboard movement and tool navigation, then discards only on confirmation", async () => {
    const { user, writes } = await portal([submission("A", "accepted"), submission("B", "submitted")]);
    await user.type(note(), "internal");
    expect(note()).toHaveAccessibleDescription(/Reject and Reopen.*Publish omits/);
    expect(button("Publish")).toBeDisabled();
    expect(window.dispatchEvent(new Event("beforeunload", { cancelable: true }))).toBe(false);
    await user.click(screen.getByRole("option", { name: /Report B/ }));
    await user.click(dialogButton("Keep editing"));
    expect(note()).toHaveValue("internal");
    await user.click(button("Close review"));
    expect(screen.getByRole("dialog")).toHaveTextContent("Discard your private note");
    await user.click(dialogButton("Keep editing"));
    await user.click(button("Leave tool"));
    expect(screen.getByRole("dialog")).toHaveTextContent("Private decision note");
    expect(screen.getByRole("dialog")).not.toHaveTextContent("internal");
    await user.click(dialogButton("Keep editing"));
    expect(note()).toHaveValue("internal");
    await user.keyboard("j");
    await user.click(dialogButton("Discard changes"));
    expect(await screen.findByRole("heading", { name: "Report B" })).toBeVisible();
    expect(note()).toHaveValue("");
    expect(window.dispatchEvent(new Event("beforeunload", { cancelable: true }))).toBe(true);
    await user.keyboard("k");
    await screen.findByRole("heading", { name: "Report A" });
    expect(note()).toHaveValue("");
    expect(writes).toEqual([]);
  });

  it("keeps notes on failed and mismatched replies and clears on a matching decision only", async () => {
    const { user, writes, reply } = await portal([submission("C", "accepted")]);
    await user.type(note(), "private detail");
    reply.mockReturnValueOnce(Response.json({ error: "Try again" }, { status: 503 }));
    await user.click(button("Reopen"));
    expect(await screen.findByText("Try again")).toBeVisible();
    expect(note()).toHaveValue("private detail");
    reply.mockReturnValueOnce(Response.json({ submission: submission("wrong", "reviewing") }));
    await user.click(button("Reopen"));
    await screen.findByText(/response was incomplete/);
    expect(note()).toHaveValue("private detail");
    await user.click(button("Reject"));
    await user.type(screen.getByLabelText(/Public reason/), "for author");
    await user.click(dialogButton("Reject"));
    await screen.findByText(/Rejected "Report C"/);
    expect(writes[writes.length - 1]).toEqual({
      path: "/api/trip-report-submissions/C/status",
      body: { status: "rejected", notes: "private detail", public_reason: "for author" },
    });
    expect(note()).toHaveValue("");
    await user.click(button("Close review"));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("keeps private text out of previews and requires explicit discard before publishing", async () => {
    const { user, writes } = await portal([submission("D", "accepted")]);
    await user.type(note(), "private detail");
    await user.click(button("Preview publish"));
    expect(await screen.findByRole("region", { name: "Publish preview" })).not.toHaveTextContent("private detail");
    expect(writes[0].body).toEqual({ publish: false });
    expect(button("Publish")).toBeDisabled();
    await user.click(button("Discard note"));
    await user.click(dialogButton("Discard note"));
    expect(note()).toHaveValue("");
    await user.click(button("Publish"));
    await screen.findByRole("dialog");
    await user.click(dialogButton("Publish"));
    expect(writes.map(({ body }) => body)).toEqual([{ publish: false }, { publish: false }, { publish: true }]);
  });

  it("moves to a matching byline and invalidates the old preview and override when attribution changes", async () => {
    const { user, writes } = await portal([submission("E", "accepted", " HALCYON ")]);
    const section = screen.getByRole("region", { name: "Publishing" });
    expect(screen.queryByRole("button", { name: "Publish" })).toBeNull();
    expect(button("Preview publish")).toBeDisabled();
    await user.click(button("Review attribution"));
    expect(section).toHaveFocus();
    expect(section.scrollIntoView).toHaveBeenCalledWith({ behavior: "auto", block: "start" });
    const unlinked = screen.getByRole("radio", { name: /unlinked/ });
    await user.click(unlinked);
    await user.click(button("Preview publish"));
    await screen.findByText("Publish preview");
    expect(writes[0].body).toEqual({ publish: false, confirm_author_name_claim: true });
    await user.click(screen.getByRole("radio", { name: "Link to Halcyon" }));
    expect(unlinked).not.toBeChecked();
    expect(screen.queryByText("Publish preview")).toBeNull();
    expect(screen.queryByText(/Preview ready/)).toBeNull();
    await user.click(button("Publish"));
    expect(await screen.findByRole("dialog")).toHaveTextContent("Halcyon (contributor profile)");
    await user.click(dialogButton("Publish"));
    expect(writes.slice(1).map(({ body }) => body)).toEqual([
      { publish: false, profile_key: "lake" },
      { publish: true, profile_key: "lake" },
    ]);
  });

  it("clears the unlinked choice when the picker changes and asks before linking another profile", async () => {
    const { user, writes } = await portal([submission("I", "accepted", "Halcyon")]);
    const unlinked = screen.getByRole("radio", { name: /unlinked/ });
    await user.click(unlinked);
    await user.click(button("Preview publish"));
    await screen.findByText("Publish preview");
    await user.click(screen.getByRole("combobox", { name: "Contributor profile" }));
    await user.click(await screen.findByRole("option", { name: /Dawn/ }));
    expect(unlinked).not.toBeChecked();
    expect(screen.queryByText("Publish preview")).toBeNull();
    expect(button("Review attribution")).toBeEnabled();
    await user.click(screen.getByRole("radio", { name: "Link to Dawn instead" }));
    await user.click(button("Preview publish"));
    expect(writes[1].body).toEqual({ publish: false, profile_key: "dawn", confirm_author_name_claim: true });
  });

  it("keeps an alias conflict actionable after dismissing the server warning", async () => {
    const { user, reply } = await portal([submission("F", "accepted", "Alias")]);
    reply.mockReturnValueOnce(Response.json({ error: 'Author name "Alias" matches contributor profile "lake".' }, { status: 409 }));
    await user.click(button("Publish"));
    await screen.findByText("Go to Publishing");
    await user.click(screen.getByRole("button", { name: /Dismiss/ }));
    expect(button("Review attribution")).toBeEnabled();
    expect(screen.getByRole("radio", { name: "Link to Halcyon" })).not.toBeChecked();
  });

  it("describes an internal-only acceptance for keyboard users and blocks publication without consent", async () => {
    const { user, writes } = await portal([{ ...submission("G", "reviewing"), publish_consent: false, reviewed_by: "other@example.org" }]);
    const message = "No publication consent. Accept records an internal decision only.";
    expect(screen.getByRole("group", { name: "Decide" })).toHaveAccessibleDescription(message);
    expect(button("Accept")).toHaveAccessibleDescription(message);
    expect(screen.getByText(/Claimed by/)).toBeVisible();
    await user.keyboard("a");
    expect(await screen.findByRole("button", { name: "Publish" })).toBeDisabled();
    expect(writes.map(({ body }) => body)).toEqual([{ status: "accepted" }]);
  });
});

describe("Trip report queue", () => {
  it("labels both records by origin and takes keyboard focus directly to the live prose", async () => {
    const { user } = await portal([submission("H", "exported")], true);
    await user.click(await screen.findByRole("button", { name: /Published.*2/ }));
    expect(screen.getByText("2 records")).toBeVisible();
    expect(screen.queryByText("a", { selector: "kbd" })).toBeNull();
    expect(screen.getByRole("option", { name: /Report H.*Original submission/ })).toBeVisible();
    await user.click(screen.getByRole("option", { name: /Report H.*Live report/ }));
    const link = await screen.findByRole("link", { name: "Jump to report body" });
    const body = screen.getByRole("group", { name: "Report body" });
    expect(link).toHaveAttribute("href", `#${body.id}`);
    link.focus();
    await user.keyboard("{Enter}");
    expect(body).toHaveFocus();
    expect(body.scrollIntoView).toHaveBeenCalledWith({ behavior: "auto", block: "start" });
    await user.tab();
    expect(screen.getByRole("textbox", { name: "Introduction" })).toHaveFocus();
    fireEvent.change(screen.getByLabelText("Byline"), { target: { value: "Halcyon" } });
    await user.keyboard("{Control>}s{/Control}");
    expect(screen.getByRole("group", { name: "Byline and attribution" })).toHaveFocus();
    await user.click(screen.getByRole("radio", { name: /unlinked/ }));
    fireEvent.change(screen.getByLabelText("Byline"), { target: { value: "Dawn" } });
    expect(screen.getByRole("radio", { name: /unlinked/ })).not.toBeChecked();
  });

  it("keeps the public link and omits action hints for an empty queue", async () => {
    await portal([]);
    expect(await screen.findByRole("link", { name: "Open the public submission form" })).toHaveAttribute("href", "/reports/submit");
    expect(screen.queryByText("j", { selector: "kbd" })).toBeNull();
    expect(screen.queryByText(/Each save goes live/)).toBeNull();
  });
});
