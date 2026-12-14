// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { UnsavedWorkProvider, useUnsavedWorkRegistry } from "@/features/dev/components";
import { parsePageAddress } from "./PagePicker";
import { ProofreadingTab } from "./ProofreadingTab";
import { SuggestionQueue } from "./SuggestionQueue";
import { SuggestionDiff } from "./SuggestionDiff";

vi.setConfig({ testTimeout: 15_000 });

vi.mock("@/hooks/useSearchManifest", () => ({
  loadSearchManifestIndex: async () => ({
    query: () => [{ type: "substance", label: "Example", slug: "example" }],
  }),
}));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const page = {
  locale: "nl", kind: "article", slug: "example", sourceVersion: "first", mine: {},
  rows: ["A", "B"].map((id) => ({
    id, source: `English ${id}`, shown: `Vertaling ${id}`, field: `summary#${id === "A" ? 0 : 1}`,
    safety: id === "A", revision: 1, markup: false, status: "approved",
  })),
};
const mine = { locales: ["nl"], proofreads: ["nl"], suggestions: [] };
const credit = { displayName: null, locales: [] };
const ok = (payload: unknown) => Response.json(payload);
const failure = () => Response.json({ error: "Read failed." }, { status: 503 });

function Exit() {
  const registry = useUnsavedWorkRegistry();
  return <button onClick={() => registry.confirmExit(() => {}, "tab", { tab: "proofreading" })}>Leave tool</button>;
}

async function proofreader() {
  const user = userEvent.setup();
  const fetch = vi.fn<typeof globalThis.fetch>().mockResolvedValueOnce(ok(mine)).mockResolvedValueOnce(ok(page));
  vi.stubGlobal("fetch", fetch);
  render(<UnsavedWorkProvider><ProofreadingTab viewerRole="proofreader" /><Exit /></UnsavedWorkProvider>);
  const search = await screen.findByRole("combobox", { name: "Find substance article" });
  await user.type(search, "ex");
  await screen.findByRole("option", { name: /Example/ });
  await user.keyboard("{Enter}");
  const rows = within(await screen.findByRole("list", { name: "Paragraphs on example" })).getAllByRole("listitem");
  return { user, fetch, first: within(rows[0]), second: within(rows[1]) };
}

describe("Suggest", () => {
  it("keeps separate drafts through paragraph and tab switches and guards departure until discarded", async () => {
    const { user, fetch, first, second } = await proofreader();
    const start = first.getByRole("button", { name: "Suggest a correction" });
    start.focus();
    await user.keyboard("{Enter}");
    const input = first.getByLabelText("Your wording");
    expect(input).toHaveFocus();
    expect(input).toHaveValue("Vertaling A");
    expect(input).toHaveAttribute("lang", "nl");
    expect(input).toHaveAttribute("dir", "auto");
    expect(input).toHaveAccessibleDescription(/Change the wording/);
    const send = first.getByRole("button", { name: "Send suggestion" });
    expect(send).toBeDisabled();
    await user.type(first.getByLabelText(/Note for the translator/), "Check units");
    await user.type(input, " ");
    expect(send).toBeDisabled();
    fireEvent.submit(input.closest("form")!);
    expect(fetch).toHaveBeenCalledTimes(2);
    await user.type(input, "edit");
    expect(send).toBeEnabled();
    await user.click(second.getByRole("button", { name: "Suggest a correction" }));
    expect(second.getByLabelText("Your wording")).toHaveValue("Vertaling B");
    await user.click(second.getByRole("button", { name: "Cancel" }));
    expect(second.getByRole("button", { name: "Suggest a correction" })).toHaveFocus();
    await user.click(first.getByRole("button", { name: "Resume draft" }));
    expect(first.getByLabelText("Your wording")).toHaveValue("Vertaling A edit");
    fetch.mockResolvedValueOnce(ok(credit)).mockResolvedValueOnce(ok(page));
    await user.click(screen.getByRole("tab", { name: "Credit" }));
    expect(screen.getByRole("checkbox", { name: "Credit me publicly" })).not.toBeChecked();
    expect(screen.getByRole("checkbox")).toHaveAccessibleDescription(/a proofreader/);
    expect(screen.queryByText(/Approving a paragraph/)).toBeNull();
    await user.click(screen.getByText("Leave tool"));
    expect(screen.getByRole("dialog")).toHaveTextContent("1 unsent proofreading draft");
    await user.click(screen.getByRole("button", { name: "Keep editing" }));
    await user.click(screen.getByRole("tab", { name: "Suggest" }));
    expect(await screen.findByLabelText("Your wording")).toHaveValue("Vertaling A edit");
    expect(screen.getByLabelText(/Note for the translator/)).toHaveValue("Check units");
    await user.click(screen.getByRole("button", { name: "Discard draft" }));
    await user.click(screen.getByText("Leave tool"));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("checks the source version before restoring and keeps old text available for manual comparison", async () => {
    const { user, fetch, first } = await proofreader();
    await user.click(first.getByText("Suggest a correction"));
    await user.type(first.getByLabelText("Your wording"), " old draft");
    fetch.mockResolvedValueOnce(ok(credit)).mockResolvedValueOnce(ok({ ...page, sourceVersion: "changed" }));
    await user.click(screen.getByRole("tab", { name: "Credit" }));
    await user.click(screen.getByRole("tab", { name: "Suggest" }));
    await user.click(await screen.findByText(/Page changed/));
    expect(screen.getByText("Vertaling A old draft")).toBeVisible();
    expect(screen.queryByLabelText("Your wording")).toBeNull();
    await user.click(screen.getAllByText("Suggest a correction")[0]);
    expect(screen.getByLabelText("Your wording")).toHaveValue("Vertaling A");
  });

  it("recovers a draft when the server rejects a send because the source changed", async () => {
    const { user, fetch, first } = await proofreader();
    await user.click(first.getByText("Suggest a correction"));
    await user.type(first.getByLabelText("Your wording"), " edited");
    fetch.mockResolvedValueOnce(Response.json({ code: "SUGGESTION_SOURCE_CHANGED", error: "The English changed." }, { status: 409 }))
      .mockResolvedValueOnce(ok({ ...page, sourceVersion: "updated" }));
    await user.click(first.getByText("Send suggestion"));
    await user.click(await screen.findByText(/View earlier draft/));
    expect(screen.getByText("Vertaling A edited")).toBeVisible();
    expect(screen.queryByText(/Suggestion sent/)).toBeNull();
    expect(screen.queryByText("Send suggestion")).toBeNull();
  });

  it("keeps drafts separate across languages even for identical page and paragraph identifiers", async () => {
    const user = userEvent.setup();
    const fetch = vi.fn().mockResolvedValueOnce(ok({ ...mine, locales: ["nl", "de"], proofreads: ["nl", "de"] }))
      .mockResolvedValueOnce(ok(page)).mockResolvedValueOnce(ok({ ...page, locale: "de" })).mockResolvedValueOnce(ok(page));
    vi.stubGlobal("fetch", fetch);
    render(<ProofreadingTab viewerRole="proofreader" />);
    await user.click(await screen.findByText("Use the page address instead"));
    await user.type(screen.getByLabelText("Page address"), "example{Enter}");
    await user.click((await screen.findAllByText("Suggest a correction"))[0]);
    await user.type(screen.getByLabelText("Your wording"), " Dutch edit");
    await user.selectOptions(screen.getByLabelText("Language"), "de");
    await user.click(screen.getByText("Open page"));
    await user.click((await screen.findAllByText("Suggest a correction"))[0]);
    expect(screen.getByLabelText("Your wording")).toHaveValue("Vertaling A");
    expect(screen.getByLabelText("Your wording")).toHaveAttribute("lang", "de");
    await user.click(screen.getByText(/Unsent draft/));
    await user.click(screen.getByText("Return to page"));
    await user.click(await screen.findByText("Resume draft"));
    expect(screen.getByLabelText("Your wording")).toHaveValue("Vertaling A Dutch edit");
    expect(screen.getByLabelText("Your wording")).toHaveAttribute("lang", "nl");
  });

  it("keeps the send receipt by the paragraph, including during a failed refresh, and confirms withdrawal", async () => {
    const { user, fetch, first } = await proofreader();
    await user.click(first.getByText("Suggest a correction"));
    await user.type(first.getByLabelText("Your wording"), " edit");
    fetch.mockResolvedValueOnce(ok({ suggestion: { id: 2 } })).mockResolvedValueOnce(ok(mine)).mockResolvedValueOnce(failure());
    await user.click(first.getByText("Send suggestion"));
    expect(JSON.parse(String(fetch.mock.calls[2][1]?.body))).toEqual({
      action: "create", locale: "nl", slug: "example", kind: "article", id: "A", sourceVersion: "first", proposal: "Vertaling A edit", note: "",
    });
    expect(await screen.findByText(/Could not load the latest/)).toBeVisible();
    expect(first.getByText(/Suggestion sent.*My suggestions/).closest('[role="status"]')).toHaveAttribute("aria-live", "polite");
    expect(first.queryByText("Suggest a correction")).toBeNull();
    fetch.mockResolvedValueOnce(ok({ ...page, mine: { A: 2 } }));
    await user.click(screen.getByText("Try again"));
    expect(await first.findByText("Your suggestion is waiting")).toBeVisible();
    expect(first.getByText(/Suggestion sent/)).toBeVisible();
    fetch.mockResolvedValueOnce(ok({ suggestion: { id: 2 } })).mockResolvedValueOnce(ok(mine)).mockResolvedValueOnce(ok(page));
    await user.click(first.getByText("Withdraw my suggestion"));
    expect(await first.findByText(/Suggestion withdrawn/)).toBeVisible();
    expect(first.getByText("Suggest a correction")).toBeVisible();
    expect(first.queryByText("Resume draft")).toBeNull();
  });

  it("opens direct-only page types from a link and hides the address fallback for title search", async () => {
    const user = userEvent.setup();
    const fetch = vi.fn().mockResolvedValueOnce(ok(mine)).mockResolvedValueOnce(ok({ ...page, kind: "library", slug: "sleep" }));
    vi.stubGlobal("fetch", fetch);
    render(<ProofreadingTab viewerRole="proofreader" />);
    expect(await screen.findByText("Find a page")).toBeVisible();
    expect(screen.getByText("Use the page address instead")).toBeVisible();
    expect(screen.getByLabelText("Page address")).not.toBeVisible();
    await user.selectOptions(screen.getByLabelText("Kind of page"), "library");
    expect(screen.getByLabelText("Page address")).toBeVisible();
    await user.type(screen.getByLabelText("Page address"), "https://effectindex.com/articles/sleep/?x=1#top{Enter}");
    expect(await screen.findByRole("list", { name: "Paragraphs on sleep" })).toBeVisible();
    expect(fetch.mock.calls[1][0]).toContain("locale=nl&kind=library&slug=sleep");
    await user.selectOptions(screen.getByLabelText("Kind of page"), "replication");
    expect(screen.getByLabelText("Page address")).toHaveValue("");
    expect(screen.queryByText("English A")).toBeNull();
  });

  it.each([
    ["example", "article", "example"], ["https://dose.wiki/read/nl/example", "article", "example"],
    ["/substances/example", "article", "example"], ["ru.dose.wiki/effects/sleep", "effect", "sleep"],
    ["/replications/sky", "replication", "sky"], ["/contributors/a%20b", "profile", "a b"],
    ["/reports/sample#top", "report", "sample"],
  ])("recognizes %s", (value, kind, slug) => {
    expect(parsePageAddress(value, "article")).toEqual({ kind, slug });
  });

  it.each(["https://example.org/articles/abc", "/unsupported/abc", "/reports/a%2Fb", "https://dose.wiki/"])("rejects %s", (value) => {
    expect(parsePageAddress(value, "report")).toBeNull();
  });
});

function queue(locale: string, offset = 0, changed = false) {
  return {
    locale, offset, totalPages: 21, totalSuggestions: 24,
    pages: [{
      kind: "article", slug: "example", suggestions: [{
        id: 12, locale, kind: "article", slug: "example", field: "summary", sourceId: "source", source: "English",
        flags: { safety: true, numbersChanged: true, stripped: [] }, changed, proposer: "a proofreader",
        proposal: `Suggestion in ${locale}`, current: { shown: `Original in ${locale}`, source: "English", version: "version" },
      }],
    }],
  };
}

function deferred() {
  let resolve!: (response: Response) => void;
  const promise = new Promise<Response>((done) => { resolve = done; });
  return { promise, resolve };
}

describe("Translator review", () => {
  it("hides prior decisions and counts through a failed switch and sends only after checking the current source", async () => {
    const user = userEvent.setup();
    const dutch = deferred();
    const fetch = vi.fn().mockResolvedValueOnce(ok(queue("de"))).mockReturnValueOnce(dutch.promise)
      .mockResolvedValueOnce(ok(queue("nl", 0, true)));
    vi.stubGlobal("fetch", fetch);
    render(<SuggestionQueue locales={["de", "nl"]} />);
    expect(await screen.findByText("24 waiting on 21 pages")).toBeVisible();
    expect(screen.getByText("Accept as is")).toBeEnabled();
    await user.selectOptions(screen.getByLabelText("Language"), "nl");
    expect(screen.queryByText("24 waiting on 21 pages")).toBeNull();
    expect(screen.queryByText("Accept as is")).toBeNull();
    expect(screen.queryByText("Original in de")).toBeNull();
    await act(async () => dutch.resolve(failure()));
    expect(screen.getByText("Could not load suggestions")).toBeVisible();
    expect(screen.queryByText("Decline")).toBeNull();
    await user.click(screen.getByText("Try again"));
    expect(fetch.mock.calls[2][0]).toContain("locale=nl&offset=0");
    expect(await screen.findByText("Original in nl")).toHaveAttribute("lang", "nl");
    expect(screen.getByText("Accept as is")).toBeDisabled();
    expect(screen.getByText("Changes a number or unit")).toBeVisible();
    await user.click(screen.getByRole("checkbox", { name: /I checked/ }));
    fetch.mockResolvedValueOnce(ok({ suggestion: {} })).mockResolvedValueOnce(ok({ ...queue("nl"), pages: [], totalPages: 0, totalSuggestions: 0 }));
    await user.click(screen.getByText("Accept as is"));
    expect(JSON.parse(fetch.mock.calls[3][1].body)).toMatchObject({ action: "accept", locale: "nl", id: 12, confirmedVersion: "version" });
    expect(await screen.findByText(/No suggestions are waiting/)).toBeVisible();
  });

  it("ignores a late result from an earlier language request", async () => {
    const user = userEvent.setup();
    const german = deferred();
    const fetch = vi.fn().mockReturnValueOnce(german.promise).mockResolvedValueOnce(ok(queue("nl")));
    vi.stubGlobal("fetch", fetch);
    render(<SuggestionQueue locales={["de", "nl"]} />);
    await user.selectOptions(screen.getByLabelText("Language"), "nl");
    expect(await screen.findByText("Original in nl")).toBeVisible();
    await act(async () => german.resolve(ok(queue("de"))));
    expect(screen.queryByText("Original in de")).toBeNull();
    expect(screen.getByText("Original in nl")).toBeVisible();
  });

  it("retries the requested offset and refuses mismatched queue and card identities", async () => {
    const user = userEvent.setup();
    const mixed = queue("nl", 20);
    mixed.pages[0].suggestions[0].locale = "de";
    const fetch = vi.fn().mockResolvedValueOnce(ok(queue("nl"))).mockResolvedValueOnce(failure())
      .mockResolvedValueOnce(ok(queue("nl", 0))).mockResolvedValueOnce(ok(mixed)).mockResolvedValueOnce(ok(queue("nl", 20)));
    vi.stubGlobal("fetch", fetch);
    render(<SuggestionQueue locales={["nl"]} />);
    await user.click(await screen.findByText("Next pages"));
    expect(await screen.findByText("Could not load suggestions")).toBeVisible();
    for (let i = 0; i < 2; i++) {
      await user.click(screen.getByText("Try again"));
      expect(await screen.findByText(/did not match the requested language/)).toBeVisible();
      expect(screen.queryByText("Accept as is")).toBeNull();
    }
    await user.click(screen.getByText("Try again"));
    expect(await screen.findByText("Previous pages")).toBeEnabled();
    expect(screen.getByText("Next pages")).toBeDisabled();
    for (const [url] of fetch.mock.calls.slice(1)) expect(url).toContain("locale=nl&offset=20");
  });

  it("keeps a late decision receipt from replacing the newly selected queue", async () => {
    const user = userEvent.setup();
    const decision = deferred();
    const fetch = vi.fn().mockResolvedValueOnce(ok(queue("de"))).mockReturnValueOnce(decision.promise)
      .mockResolvedValueOnce(ok(queue("nl")));
    vi.stubGlobal("fetch", fetch);
    render(<SuggestionQueue locales={["de", "nl"]} />);
    await user.click(await screen.findByText("Accept as is"));
    await user.selectOptions(screen.getByLabelText("Language"), "nl");
    await act(async () => decision.resolve(ok({ suggestion: {} })));
    expect(screen.getByText("Original in nl")).toBeVisible();
    expect(screen.queryByText(/Accepted\. Readers/)).toBeNull();
    expect(fetch).toHaveBeenCalledTimes(3);
  });

  it("explains page credit to translators and keeps semantic edits in the diff", async () => {
    const user = userEvent.setup();
    const fetch = vi.fn().mockResolvedValueOnce(ok({ ...mine, proofreads: [] })).mockResolvedValueOnce(ok(queue("nl"))).mockResolvedValueOnce(ok(credit));
    vi.stubGlobal("fetch", fetch);
    render(<ProofreadingTab viewerRole="translator" />);
    await user.click(await screen.findByRole("tab", { name: "Credit" }));
    expect(screen.getByText(/once every paragraph is approved/)).toBeVisible();
    expect(screen.queryByText(/If a translator accepts/)).toBeNull();
    const { container } = render(<SuggestionDiff before="oude zin" after="nieuwe zin" locale="nl" />);
    expect(container.querySelector("del")).toHaveTextContent("oude");
    expect(container.querySelector("ins")).toHaveTextContent("nieuwe");
  });
});
