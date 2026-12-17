// @vitest-environment jsdom
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Reference } from "@/schema";
import {
  ArticleEditProvider,
  ArticleFieldCommitError,
  type ArticleEditContextValue,
  type EditableFieldValue,
} from "./ArticleEditContext";
import { EditableValue } from "./EditableValue";

vi.mock("@/components/common/Icon", () => ({
  Icon: ({ icon }: { icon: string }) => <span data-icon={icon} aria-hidden />,
}));

function renderWithProvider(
  commit: ArticleEditContextValue["commit"],
  children: ReactNode = <span>Original note.</span>,
  extra?: Omit<ArticleEditContextValue, "commit">,
) {
  return render(
    <ArticleEditProvider value={{ commit, ...extra }}>
      <EditableValue path="dosage.routes[1].notes" value="Original note." label="Oral notes">
        {children}
      </EditableValue>
    </ArticleEditProvider>,
  );
}

describe("EditableValue when the stored value moved underneath it", () => {
  function stubSurface(initial: string) {
    const store = { value: initial };
    const commit = vi.fn(
      async (
        _path: string,
        next: EditableFieldValue,
        expected: EditableFieldValue,
      ) => {
        if (expected !== store.value) {
          throw new ArticleFieldCommitError(
            "This field changed since the article was loaded. Reload the article, then make the edit again.",
            "FIELD_CONFLICT",
          );
        }
        store.value = next as string;
        return next;
      },
    );
    return { store, commit };
  }

  async function openAndType(text: string) {
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Edit Oral notes" }));
    await user.type(screen.getByRole("textbox", { name: "Edit Oral notes" }), text);
    return user;
  }

  it("refuses, shows what landed, and persists the typed text on the retry", async () => {
    const { store, commit } = stubSurface("Original note.");
    store.value = "Someone else's note.";
    renderWithProvider(commit, <span>Original note.</span>, {
      refreshStoredValue: () => store.value,
    });

    const user = await openAndType(" Corrected.{Enter}");

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "This field changed since the article was loaded.",
    );
    expect(screen.getByRole("textbox", { name: "Edit Oral notes" })).toHaveValue(
      "Original note. Corrected.",
    );
    expect(screen.getByText("Someone else's note.")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /Apply my text to preview/ }));

    expect(commit).toHaveBeenLastCalledWith(
      "dosage.routes[1].notes",
      "Original note. Corrected.",
      "Someone else's note.",
    );
    expect(store.value).toBe("Original note. Corrected.");
    await waitFor(() =>
      expect(
        screen.queryByRole("textbox", { name: "Edit Oral notes" }),
      ).toBeNull(),
    );
  });

  it("does not overwrite what landed on a stray blur", async () => {
    const { store, commit } = stubSurface("Original note.");
    store.value = "Someone else's note.";
    renderWithProvider(commit, <span>Original note.</span>, {
      refreshStoredValue: () => store.value,
    });

    const user = await openAndType(" Corrected.{Enter}");
    await screen.findByRole("alert");
    expect(commit).toHaveBeenCalledTimes(1);

    await user.click(document.body);

    expect(commit).toHaveBeenCalledTimes(1);
    expect(store.value).toBe("Someone else's note.");
    expect(screen.getByRole("textbox", { name: "Edit Oral notes" })).toHaveValue(
      "Original note. Corrected.",
    );
  });
});

describe("EditableValue keyboard safety", () => {
  function renderField(as: "span" | "div" = "span") {
    const commit = vi.fn(async (_path: string, next: EditableFieldValue) => next);
    render(
      <ArticleEditProvider value={{ commit }}>
        <EditableValue path="summary" value="Original note." label="Summary" as={as}>
          <span>Original note.</span>
        </EditableValue>
      </ArticleEditProvider>,
    );
    return { commit, user: userEvent.setup() };
  }
  const textbox = () => screen.getByRole("textbox", { name: "Edit Summary" });
  const open = (user: ReturnType<typeof userEvent.setup>) =>
    user.click(screen.getByRole("button", { name: "Edit Summary" }));

  it("closes an unchanged field on the first Esc", async () => {
    const { user, commit } = renderField();
    await open(user);
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("textbox", { name: "Edit Summary" })).toBeNull();
    expect(screen.queryByRole("button", { name: /Restore discarded text/ })).toBeNull();
    expect(commit).not.toHaveBeenCalled();
  });

  it("keeps changed text on one Esc and offers it back after a second Esc", async () => {
    const { user, commit } = renderField();
    await open(user);
    await user.type(textbox(), " Typed by hand.");
    await user.keyboard("{Escape}");
    expect(textbox()).toHaveValue("Original note. Typed by hand.");
    expect(screen.getByRole("alert")).toHaveTextContent("Press Esc again to discard");

    await user.click(screen.getByRole("button", { name: "Keep editing" }));
    expect(screen.queryByRole("alert")).toBeNull();
    expect(textbox()).toHaveValue("Original note. Typed by hand.");

    await user.keyboard("{Escape}{Escape}");
    expect(screen.queryByRole("textbox", { name: "Edit Summary" })).toBeNull();
    expect(commit).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: /Restore discarded text/ }));
    expect(textbox()).toHaveValue("Original note. Typed by hand.");
    expect(screen.queryByRole("button", { name: /Restore discarded text/ })).toBeNull();
  });

  it("forgets discarded text on request", async () => {
    const { user } = renderField();
    await open(user);
    await user.type(textbox(), " Gone.");
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    await user.click(screen.getByRole("button", { name: "Forget discarded text" }));
    expect(screen.queryByRole("button", { name: /Restore discarded text/ })).toBeNull();
  });

  it("adds a line on Enter in prose and applies on Cmd or Ctrl+Enter", async () => {
    const { user, commit } = renderField("div");
    await open(user);
    await user.type(textbox(), "{Enter}Second paragraph.");
    expect(textbox()).toHaveValue("Original note.\nSecond paragraph.");
    expect(commit).not.toHaveBeenCalled();
    expect(screen.getByText(/Cmd\/Ctrl\+Enter applies/)).toBeInTheDocument();

    await user.keyboard("{Control>}{Enter}{/Control}");
    expect(commit).toHaveBeenCalledWith("summary", "Original note.\nSecond paragraph.", "Original note.");
  });

  it("applies a one-line field on Enter", async () => {
    const { user, commit } = renderField("span");
    await open(user);
    await user.type(textbox(), " More.{Enter}");
    expect(commit).toHaveBeenCalledWith("summary", "Original note. More.", "Original note.");
  });

  it("applies prose on Cmd+Enter", async () => {
    const { user, commit } = renderField("div");
    await open(user);
    await user.type(textbox(), " More.");
    await user.keyboard("{Meta>}{Enter}{/Meta}");
    expect(commit).toHaveBeenCalledWith("summary", "Original note. More.", "Original note.");
  });
});

describe("EditableValue bulk citation links", () => {
  const WORKS: Record<string, unknown> = {
    "10.1016/s1355-0306(02)71832-7": {
      title: ["A review of the public domain literature"],
      author: [{ given: "Ada", family: "Lovelace" }],
      issued: { "date-parts": [[2002]] },
      "container-title": ["Science & Justice"],
    },
    "10.1038/s41467-023-44016-1": {
      title: ["Pharmacology of 2C-B"],
      author: [{ given: "Alan", family: "Turing" }],
      issued: { "date-parts": [[2023, 12, 4]] },
      "container-title": ["Nature Communications"],
    },
  };

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("converts pasted DOI links to citations and adds each source once on apply", async () => {
    vi.stubGlobal("fetch", vi.fn(async (input: string) => {
      const doi = decodeURIComponent(String(input).split("/works/")[1] ?? "");
      return { ok: true, json: async () => ({ message: WORKS[doi] }) };
    }));
    const commit = vi.fn(async (_path: string, next: EditableFieldValue) => next);
    const addReference = vi.fn((reference: Reference) => reference.id);
    render(
      <ArticleEditProvider value={{ commit, addReference, references: [] }}>
        <EditableValue path="summary" value="" label="Summary" as="div">
          <span />
        </EditableValue>
      </ArticleEditProvider>,
    );
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Edit Summary" }));
    await user.paste("A class[https://doi.org/10.1016/S1355-0306(02)71832-7] first made in 1974[https://doi.org/10.1016/S1355-0306(02)71832-7][cite:poulie-2020-dark-classics-nbomes] and an agonist.[https://doi.org/10.1038%2Fs41467-023-44016-1]");

    await user.click(screen.getByRole("button", { name: "Convert 3 links to citations" }));

    const textbox = screen.getByRole("textbox", { name: "Edit Summary" });
    await waitFor(() => expect(textbox).toHaveValue(
      "A class[cite:doi-10-1016-s1355-0306-02-71832-7] first made in 1974[cite:doi-10-1016-s1355-0306-02-71832-7][cite:poulie-2020-dark-classics-nbomes] and an agonist.[cite:doi-10-1038-s41467-023-44016-1]",
    ));
    expect(screen.getByText("Converted 3 links (2 added, 0 reused).")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Convert .* citation/ })).toBeNull();
    expect(textbox).toHaveFocus();
    expect(commit).not.toHaveBeenCalled();
    expect(addReference).not.toHaveBeenCalled();

    await user.keyboard("{Control>}{Enter}{/Control}");

    await waitFor(() => expect(addReference).toHaveBeenCalledTimes(2));
    expect(addReference.mock.calls.map(([reference]) => reference)).toMatchObject([
      { id: "doi-10-1016-s1355-0306-02-71832-7", authors: ["Ada Lovelace"], year: "2002", containerTitle: "Science & Justice" },
      { id: "doi-10-1038-s41467-023-44016-1", authors: ["Alan Turing"], year: "2023", containerTitle: "Nature Communications" },
    ]);
  });
});
