// @vitest-environment jsdom
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Reference } from "@/schema";
import { CitePopover } from "./CitePopover";

vi.mock("@/components/common/Icon", () => ({
  Icon: ({ icon }: { icon: string }) => <span data-icon={icon} aria-hidden />,
}));

const CROSSREF_WORK = {
  message: {
    title: ["Pharmacology of 2C-B"],
    author: [{ given: "Ada", family: "Lovelace" }, { given: "Alan", family: "Turing" }],
    issued: { "date-parts": [[2023, 12]] },
    "container-title": ["Nature Communications"],
    publisher: "Springer Science and Business Media LLC",
    volume: "14",
    page: "8221",
    URL: "https://doi.org/10.1038/s41467-023-44016-1",
  },
};

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("CitePopover quick add", () => {
  it("keeps the authors, year, and journal from the DOI lookup", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, json: async () => CROSSREF_WORK })));
    const addReference = vi.fn((reference: Reference) => reference.id);
    const onInsert = vi.fn();
    const user = userEvent.setup();
    render(
      <CitePopover
        open
        onOpenChange={() => {}}
        references={[]}
        addReference={addReference}
        onInsert={onInsert}
      />,
    );

    await user.type(screen.getByLabelText(/DOI, PubMed, ISBN, URL/), "https://doi.org/10.1038%2Fs41467-023-44016-1");
    await user.click(screen.getByRole("button", { name: /Add Journal article/ }));

    await waitFor(() => expect(onInsert).toHaveBeenCalledWith("[cite:doi-10-1038-s41467-023-44016-1]"));
    expect(addReference.mock.calls[0][0]).toMatchObject({
      id: "doi-10-1038-s41467-023-44016-1",
      title: "Pharmacology of 2C-B",
      authors: ["Ada Lovelace", "Alan Turing"],
      year: "2023",
      date: "2023-12",
      containerTitle: "Nature Communications",
      publisher: "Springer Science and Business Media LLC",
      volume: "14",
      pages: "8221",
      doi: "10.1038/s41467-023-44016-1",
    });
  });

  it("reuses an already-cited DOI immediately without fetching Crossref", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const addReference = vi.fn((reference: Reference) => reference.id);
    const onInsert = vi.fn();
    const user = userEvent.setup();
    const existing: Reference = {
      id: "existing-2cb-paper",
      type: "journal_article",
      title: "Pharmacology of 2C-B",
      authors: ["Ada Lovelace"],
      year: "2023",
      date: "2023-12",
      containerTitle: "Nature Communications",
      siteName: null,
      publisher: null,
      volume: null,
      issue: null,
      pages: null,
      articleNumber: null,
      doi: "10.1038/s41467-023-44016-1",
      pmid: null,
      isbn: null,
      url: "https://doi.org/10.1038/s41467-023-44016-1",
      accessedAt: null,
      sourceType: "primary_literature",
      quality: "high",
      apaText: null,
    };

    render(
      <CitePopover
        open
        onOpenChange={() => {}}
        references={[existing]}
        addReference={addReference}
        onInsert={onInsert}
      />,
    );

    await user.type(screen.getByLabelText(/DOI, PubMed, ISBN, URL/), "https://doi.org/10.1038/s41467-023-44016-1");
    await user.click(screen.getByRole("button", { name: /Cite existing source here/ }));

    expect(onInsert).toHaveBeenCalledWith("[cite:existing-2cb-paper]");
    expect(addReference).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
