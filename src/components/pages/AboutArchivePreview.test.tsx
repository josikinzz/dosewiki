// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AboutArchivePreview, previewRecordName } from "./AboutArchivePreview";

const format = (text: string, values?: Record<string, unknown>) =>
  text.replace(/{{\s*(\w+)\s*}}/g, (_, key: string) => String(values?.[key] ?? ""));
vi.mock("@/i18n/client", () => ({ useT: () => format }));
vi.mock("./MoleculeImage", () => ({ MoleculeImage: () => null }));

const complete = { json: JSON.stringify({ id: "caffeine", title: "Caffeine" }, null, 2), truncated: false };
const excerpt = { json: '{\n  "id": "1cp-al-lad",\n  "title": "1cP-AL-LAD",\n  "dosage": {', truncated: true };

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("About archive preview", () => {
  it("labels a complete record as JSON and a partial one as an excerpt with the full download beside it", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("navigator", { clipboard: { writeText } });
    vi.spyOn(Math, "random").mockReturnValue(0.9);
    render(<AboutArchivePreview previewSnapshots={[complete, excerpt]} downloads={{ substances: true }} />);

    expect(screen.getByRole("button", { name: "Copy JSON" })).toBeInTheDocument();
    expect(document.getElementById("about-preview-truncation")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Shuffle" }));
    const copy = screen.getByRole("button", { name: "Copy excerpt" });
    const note = document.getElementById("about-preview-truncation")!;
    expect(copy).toHaveAttribute("aria-describedby", "about-preview-truncation");
    expect(note).toHaveTextContent("not valid JSON");
    expect(note.querySelector("a[download]")).toHaveAttribute("href", "/open-data/SubstanceIndex.json");

    fireEvent.click(copy);
    await waitFor(() => expect(screen.getByRole("button", { name: "Excerpt copied" })).toBeInTheDocument());
    expect(writeText).toHaveBeenCalledWith(excerpt.json);
  });

  it("starts a shuffled record at its name without moving focus", () => {
    vi.spyOn(Math, "random").mockReturnValue(0.9);
    render(<AboutArchivePreview previewSnapshots={[complete, excerpt]} downloads={{}} />);
    const scroller = document.querySelector<HTMLElement>("[data-preview-scroll]")!;
    const shuffle = screen.getByRole("button", { name: "Shuffle" });
    expect(document.querySelector("[data-preview-record-name]")).toHaveTextContent("Caffeine");

    scroller.scrollTop = 1550;
    shuffle.focus();
    fireEvent.click(shuffle);

    expect(scroller.scrollTop).toBe(0);
    expect(document.activeElement).toBe(shuffle);
    expect(document.querySelector("[data-preview-record-name]")).toHaveTextContent("1cP-AL-LAD");
    const live = document.querySelector("[data-preview-announcement]")!;
    expect(live).toHaveAttribute("aria-live", "polite");
    expect(live).toHaveTextContent("Showing 1cP-AL-LAD");
  });

  it("keeps the full archive filename in a row that can wrap", () => {
    render(
      <AboutArchivePreview
        previewSnapshots={[complete]}
        downloads={{ molecules: { count: 1234, bytes: 5_000_000 } }}
        showMoleculePreview={false}
      />,
    );
    const button = screen.getByRole("button", { name: /dosewiki-molecules\.zip/ });
    const name = screen.getByText("dosewiki-molecules.zip");
    expect(name.className).not.toMatch(/\btruncate\b/);
    expect(button.className).toMatch(/\bh-auto\b/);
    expect(name.parentElement).toHaveAttribute("data-download-row-text");
    expect(name.parentElement!.className).toMatch(/\bflex-col\b/);
  });

  it("reads the record name from an excerpt that is not valid JSON", () => {
    expect(previewRecordName(excerpt.json)).toBe("1cP-AL-LAD");
    expect(previewRecordName('{\n  "id": "lsd",\n  "dosage": {')).toBe("lsd");
  });
});
