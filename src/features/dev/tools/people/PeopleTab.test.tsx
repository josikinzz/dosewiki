// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { UnsavedWorkProvider } from "@/features/dev/components/unsavedWork";
import type { MemberRow } from "../members/membersModel";
import { PeopleTab } from "./PeopleTab";
import { fetchPeople } from "./peopleModel";

vi.setConfig({ testTimeout: 15_000 });

const sol: MemberRow = { username: "Sol", email: "sol@example.org", role: "proofreader", proofreadLocales: ["fr"] };
const mira = { username: "Mira", email: "mira@example.org", role: "contributor" };
const directory = { self: "admin@example.org", members: [sol, mira], links: [] };
const record = { email: sol.email, locale: "fr", accepted: 4, edited: 2, declined: 0, pending: 1, withdrawn: 0 };

async function renderPeople({ stats = [record], failFirst = false, person = sol } = {}) {
  const reads = { stats: 0, credit: 0 };
  vi.stubGlobal("fetch", vi.fn(async (url: string) => {
    if (url === "/api/dev/people") return Response.json({ ...directory, members: [person, mira] });
    if (url === "/api/dev/invites") return Response.json({ invites: [], continuationCursor: null });
    if (url.includes("translation-suggestions/stats")) {
      reads.stats++;
      return Response.json(failFirst && reads.stats === 1 ? { stats: null } : { stats });
    }
    if (url.includes("translation-credit")) {
      reads.credit++;
      return failFirst && reads.credit === 1 ? Response.json({ error: "Credit unavailable" }, { status: 503 }) : Response.json({ displayName: "Soleil" });
    }
    throw new Error(`Unexpected request: ${url}`);
  }));
  await act(async () => {
    render(
      <UnsavedWorkProvider>
        <PeopleTab profiles={[]} sessionProfileKey="" isDirectoryLoading={false} initialPerson={sol.email} />
      </UnsavedWorkProvider>,
    );
  });
  return reads;
}

beforeEach(() => {
  window.history.replaceState({}, "", "/dev/people");
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it("restores an existing proofreader and their languages after toggling both roles", async () => {
  const user = userEvent.setup();
  await renderPeople();
  const fields = within(await screen.findByRole("group", { name: "Permissions for Sol" }));
  const editor = fields.getByRole("checkbox", { name: "Editor" });
  const translator = fields.getByRole("checkbox", { name: "Translator" });
  await user.click(editor);
  await user.click(translator);
  expect(fields.getByText(/Includes Contributor access/)).toHaveTextContent("restores Proofreader only");
  const translation = within(fields.getByRole("group", { name: "Approved glossary languages" }));
  await user.click(translation.getByLabelText("French (fr)"));
  await user.click(editor);
  await user.click(translator);
  expect(fields.getByRole("radio", { name: "Proofreader only" })).toBeChecked();
  expect(fields.getByLabelText("French (fr)")).toBeChecked();
  expect(screen.getByRole("button", { name: "Save permissions" })).toBeDisabled();
  await user.click(translator);
  expect(fields.getByLabelText("French (fr)")).toBeChecked();
  await user.click(screen.getByRole("button", { name: "Discard" }));
  expect(fields.getByRole("radio", { name: "Proofreader only" })).toBeChecked();
  expect(fields.getByLabelText("French (fr)")).toBeChecked();
});

it("pauses hidden controls, restores a draft and guards selection of the only search result", async () => {
  const user = userEvent.setup();
  await renderPeople();
  const editor = await screen.findByRole("checkbox", { name: "Editor" });
  const ban = screen.getByRole("button", { name: "Ban" });
  const reset = screen.getByRole("button", { name: "Reset password" });
  const search = screen.getByRole("searchbox");
  await user.click(editor);
  await user.type(search, "mira");
  expect(screen.getByText("Sol is outside the current results").closest('[role="status"]')).toBeInTheDocument();
  for (const control of [editor, ban, reset]) {
    expect(control).not.toBeVisible();
    expect(control).toBeDisabled();
  }
  await user.click(screen.getByRole("button", { name: "Show Sol" }));
  expect(editor).toBeChecked();
  expect(ban).toBeEnabled();
  expect(screen.getByRole("heading", { name: "Sol" })).toHaveFocus();
  fireEvent.change(search, { target: { value: "mira" } });
  await user.click(screen.getByRole("option", { name: /Mira/ }));
  const dialog = await screen.findByRole("dialog");
  expect(dialog).toHaveTextContent("permissions for Sol");
  await user.click(within(dialog).getByRole("button", { name: "Keep editing" }));
  expect(editor).toBeChecked();
  expect(ban).toBeDisabled();
  await user.click(screen.getByRole("option", { name: /Mira/ }));
  await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Discard" }));
  expect(screen.getByRole("heading", { name: "Mira" })).toBeVisible();
  expect(screen.getByRole("checkbox", { name: "Editor" })).not.toBeChecked();
});

it.each(["member", "invite"])("returns keyboard focus from the complete role guide to %s permissions", async (source) => {
  const user = userEvent.setup();
  await renderPeople();
  await screen.findByRole("heading", { name: "Sol" });
  if (source === "invite") await user.click(screen.getByRole("tab", { name: "Invites" }));
  const fields = screen.getByRole("group", { name: source === "invite" ? "Invite permissions" : "Permissions for Sol" });
  within(fields).getByRole("button", { name: "What each role can do" }).focus();
  await user.keyboard("{Enter}");
  expect(screen.getByRole("heading", { name: "What each role can do" })).toHaveFocus();
  expect(screen.getByRole("heading", { name: "Proofreader" })).toBeVisible();
  expect(screen.getByText(/Admin accounts are managed separately/)).toBeVisible();
  await user.click(screen.getByRole("button", { name: `Return to ${source} permissions` }));
  expect(fields).toHaveFocus();
});

it("announces and retries each failed secondary read without losing a permission draft", async () => {
  const user = userEvent.setup();
  const reads = await renderPeople({ failFirst: true });
  const proof = within(await screen.findByRole("region", { name: "Proofreading record" }));
  const credit = within(await screen.findByRole("region", { name: "Translation credit" }));
  expect(proof.getByRole("alert")).toHaveTextContent("Could not load the proofreading record");
  expect(credit.getByRole("alert")).toHaveTextContent("Credit unavailable");
  expect(screen.queryByText(/Make translator/)).toBeNull();
  const editor = screen.getByRole("checkbox", { name: "Editor" });
  await user.click(editor);
  await user.click(proof.getByRole("button", { name: "Try again" }));
  expect(await proof.findByRole("button", { name: "Make translator" })).toBeVisible();
  expect(within(proof.getByRole("row", { name: /French/ })).getAllByRole("cell").map((cell) => cell.textContent)).toEqual(["4", "2", "0", "1", "Make translator"]);
  expect(reads).toEqual({ stats: 2, credit: 1 });
  await user.click(credit.getByRole("button", { name: "Try again" }));
  expect(await credit.findByText("Public credit name: Soleil")).toBeVisible();
  expect(reads).toEqual({ stats: 2, credit: 2 });
  expect(editor).toBeChecked();
});

it("omits promotion guidance when every recorded language already has translation access", async () => {
  await renderPeople({ person: { ...sol, role: "translator", glossaryLocales: ["fr"], proofreadLocales: [] } });
  expect(await screen.findByRole("row", { name: /French/ })).toHaveTextContent("Translator");
  expect(screen.queryByText(/Make translator/)).toBeNull();
});

it.each([{}, { ...directory, members: [null] }, { ...directory, links: [{}] }, { ...directory, self: "" }])("rejects a malformed directory %#", async (body) => {
  vi.stubGlobal("fetch", async () => Response.json(body));
  await expect(fetchPeople()).rejects.toThrow("incomplete directory");
});
