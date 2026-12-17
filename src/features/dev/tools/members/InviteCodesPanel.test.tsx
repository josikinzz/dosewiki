// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it, vi } from "vitest";
import InviteCodesPanel from "./InviteCodesPanel";
import { fetchInviteCodes, type InviteCodeSummary, type MintInviteInput } from "./inviteCodeRequests";

vi.setConfig({ testTimeout: 15_000 });

const example: InviteCodeSummary = {
  id: "first",
  role: "contributor",
  createdBy: "admin@example.org",
  createdAt: "2026-12-14T00:15:00Z",
  expiresAt: "2026-12-21T00:15:00Z",
  maxUses: 1,
  redemptions: [],
  status: "active",
};

function renderInvites({ failReplacement = false } = {}) {
  const requests: MintInviteInput[] = [];
  const invites: InviteCodeSummary[] = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    if (url !== "/api/dev/invites") throw new Error("Unexpected request");
    if (init?.method !== "POST") return Response.json({ invites, continuationCursor: null });
    const input: MintInviteInput = JSON.parse(String(init.body));
    requests.push(input);
    if (failReplacement && requests.length > 1) return Response.json({ error: "Creation failed" }, { status: 503 });
    const invite = { ...example, ...input, id: String(requests.length) };
    invites.unshift(invite);
    return Response.json({ invite, code: `sample-${invite.id}` });
  }));
  render(<InviteCodesPanel />);
  return requests;
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const createButton = () => screen.getByRole("button", { name: "Create invite code" });
const optionalLanguages = () => screen.getByRole("button", { name: /Proofreading languages/ });

it("restores a French proofreader-only invite after reversing Editor and Translator", async () => {
  const user = userEvent.setup();
  const requests = renderInvites();
  await user.click(screen.getByRole("radio", { name: "Proofreader only" }));
  expect(createButton()).toBeDisabled();
  expect(screen.getByRole("form")).toHaveTextContent("Choose at least one proofreading language");
  expect(screen.queryByText(/Choose.*Translator/)).toBeNull();
  await user.click(screen.getByLabelText("French (fr)"));
  for (const name of ["Editor", "Translator"]) {
    const toggle = screen.getByRole("checkbox", { name });
    await user.click(toggle);
    expect(screen.getByText("French")).toBeVisible();
    await user.click(toggle);
    expect(screen.getByRole("radio", { name: "Proofreader only" })).toBeChecked();
    expect(screen.getByLabelText("French (fr)")).toBeChecked();
  }
  expect(screen.getByRole("form")).toHaveTextContent("Proofreading languages: French.");
  await user.click(createButton());
  const dialog = screen.getByRole("dialog");
  expect(dialog).toHaveAccessibleDescription(/Proofreading languages: French/);
  expect(requests).toHaveLength(0);
  await user.click(within(dialog).getByRole("button", { name: "Create invite code" }));
  expect(await screen.findByTestId("minted-invite-code")).toHaveTextContent("sample-1");
  await waitFor(() => expect(screen.getByRole("heading", { name: "Proofreader invite ready" })).toHaveFocus());
  expect(requests).toEqual([{ role: "proofreader", glossaryLocales: [], proofreadLocales: ["fr"], expiresInDays: 7, maxUses: 1 }]);
});

it("reviews and confirms the same complete mixed grant and keeps the note out of the UTC handoff", async () => {
  const user = userEvent.setup();
  const requests = renderInvites();
  await user.click(screen.getByRole("checkbox", { name: "Translator" }));
  expect(createButton()).toBeDisabled();
  await user.click(within(screen.getByRole("group", { name: "Approved glossary languages" })).getByLabelText("German (de)"));
  await user.click(optionalLanguages());
  await user.click(within(screen.getByRole("group", { name: /Proofreading languages/ })).getByLabelText("French (fr)"));
  await user.click(optionalLanguages());
  expect(screen.getByText("French")).toBeVisible();
  fireEvent.change(screen.getByLabelText("Note"), { target: { value: "Private reminder" } });
  fireEvent.change(screen.getByLabelText("Uses"), { target: { value: "3" } });
  const review = screen.getByText("Translation languages: German.").parentElement!;
  expect(review).toHaveAttribute("aria-live", "polite");
  for (const text of ["Translator", "3 uses", "Proofreading languages: French.", "7 days", "UTC", "Anyone with the code can redeem it", "Only admins see the note"]) {
    expect(review).toHaveTextContent(text);
  }
  await user.click(createButton());
  const dialog = screen.getByRole("dialog");
  expect(dialog).toHaveTextContent(review.textContent!);
  expect(dialog).toHaveTextContent("Private note: Private reminder");
  await user.click(within(dialog).getByRole("button", { name: "Create invite code" }));
  const message = await screen.findByLabelText("Message to send");
  expect(message).toHaveTextContent("Approved glossary languages: German");
  expect(message).toHaveTextContent("Proofreading languages: French");
  expect(message).toHaveTextContent("Dec 21, 2026, 12:15 AM UTC");
  expect(message).not.toHaveTextContent("Private reminder");
  expect(requests[0]).toMatchObject({ role: "translator", glossaryLocales: ["de"], proofreadLocales: ["fr"], maxUses: 3 });
});

it.each(["proofreading", "multiple uses"])("confirms Contributor invites with %s before sending any request", async (extra) => {
  const user = userEvent.setup();
  const requests = renderInvites();
  if (extra === "proofreading") {
    await user.click(optionalLanguages());
    await user.click(within(screen.getByRole("group", { name: /Proofreading languages/ })).getByLabelText("French (fr)"));
  } else {
    fireEvent.change(screen.getByLabelText("Uses"), { target: { value: "2" } });
  }
  await user.click(createButton());
  const dialog = screen.getByRole("dialog");
  expect(dialog).toHaveTextContent(extra === "proofreading" ? "Proofreading languages: French" : "2 uses");
  await user.click(within(dialog).getByRole("button", { name: "Cancel" }));
  expect(requests).toHaveLength(0);
});

it("creates a default invite immediately and guards both dismissal and replacement until copied", async () => {
  const user = userEvent.setup();
  const requests = renderInvites();
  await user.click(createButton());
  expect(await screen.findByTestId("minted-invite-code")).toHaveTextContent("sample-1");
  expect(requests[0]).toMatchObject({ role: "contributor", expiresInDays: 7, maxUses: 1 });
  const clipboard = vi.spyOn(navigator.clipboard, "writeText").mockRejectedValueOnce(new Error("Denied")).mockResolvedValue(undefined);
  await user.click(screen.getByRole("button", { name: "Copy code" }));
  expect(screen.getByRole("alert")).toHaveTextContent("Copy failed");
  for (const name of ["Dismiss", "Create invite code"]) {
    await user.click(screen.getByRole("button", { name }));
    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveTextContent("Dismissing leaves it active");
    expect(dialog).toHaveTextContent("Revoke");
    await user.click(within(dialog).getByRole("button", { name: "Keep code" }));
    expect(screen.getByTestId("minted-invite-code")).toHaveTextContent("sample-1");
    expect(requests).toHaveLength(1);
  }
  await user.click(screen.getByRole("button", { name: "Copy link" }));
  expect(clipboard).toHaveBeenLastCalledWith(expect.stringContaining("code=sample-1"));
  await user.click(createButton());
  await waitFor(() => expect(screen.getByTestId("minted-invite-code")).toHaveTextContent("sample-2"));
  await user.click(screen.getByRole("checkbox", { name: "Editor" }));
  await user.click(createButton());
  const dialog = screen.getByRole("dialog");
  expect(dialog).toHaveTextContent("Replace the uncopied code?");
  expect(dialog).toHaveTextContent("Editor");
  await user.click(within(dialog).getByRole("button", { name: "Dismiss and create invite code" }));
  await waitFor(() => expect(screen.getByTestId("minted-invite-code")).toHaveTextContent("sample-3"));
  expect(screen.getAllByRole("button", { name: "Revoke invite" })).toHaveLength(3);
});

it("keeps the uncopied code and the reviewed draft when a replacement fails", async () => {
  const user = userEvent.setup();
  renderInvites({ failReplacement: true });
  await user.click(createButton());
  await screen.findByTestId("minted-invite-code");
  await user.click(screen.getByRole("checkbox", { name: "Editor" }));
  await user.click(screen.getByRole("button", { name: "Switch to Proofreader only" }));
  expect(screen.getByRole("radio", { name: "Proofreader only" })).toBeChecked();
  await user.click(screen.getByLabelText("French (fr)"));
  await user.click(createButton());
  await user.click(screen.getByRole("button", { name: "Dismiss and create invite code" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("Creation failed");
  expect(screen.getByTestId("minted-invite-code")).toHaveTextContent("sample-1");
  expect(screen.getByLabelText("French (fr)")).toBeChecked();
  await user.click(createButton());
  expect(screen.getByRole("dialog")).toHaveTextContent("Replace the uncopied code?");
});

it("labels partial counts until the last page and preserves active-only revoke actions", async () => {
  const user = userEvent.setup();
  vi.stubGlobal("fetch", async (url: string) => Response.json(url.includes("cursor=")
    ? { invites: [{ ...example, id: "older", status: "expired" }], continuationCursor: null }
    : { invites: [example], continuationCursor: "older" }));
  render(<InviteCodesPanel />);
  await screen.findByRole("button", { name: "Load older codes" });
  expect(within(screen.getByRole("group", { name: "Show codes" })).getByRole("button", { name: "All, 1 loaded" })).toBeVisible();
  expect(screen.getByRole("button", { name: "Active, 1 loaded" })).toBeVisible();
  await user.click(screen.getByRole("button", { name: "Load older codes" }));
  expect(await screen.findByRole("button", { name: "All, 2" })).toBeVisible();
  expect(screen.getByRole("button", { name: "Active, 1" })).toBeVisible();
  expect(screen.getAllByRole("button", { name: "Revoke invite" })).toHaveLength(1);
});

it.each([{}, { invites: "no", continuationCursor: null }, { invites: [example], continuationCursor: 2 }, { invites: [{ ...example, redemptions: [null] }], continuationCursor: null }])("rejects malformed history %#", async (body) => {
  vi.stubGlobal("fetch", async () => Response.json(body));
  await expect(fetchInviteCodes()).rejects.toThrow("incomplete invite history");
});
