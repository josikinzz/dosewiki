// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AboutArchivePreview, previewRecordName } from "./AboutArchivePreview";

const format = (text: string, values?: Record<string, unknown>) =>
  text.replace(/{{\s*(\w+)\s*}}/g, (_, key: string) => String(values?.[key] ?? ""));
const ui = vi.hoisted(() => ({ locale: "en" }));
vi.mock("@/i18n/client", () => ({ useT: () => format, useUiLocale: () => ui.locale }));
vi.mock("./MoleculeImage", () => ({ MoleculeImage: () => null }));

const complete = { json: JSON.stringify({ id: "caffeine", title: "Caffeine" }, null, 2), truncated: false };
const excerpt = { json: '{\n  "id": "1cp-al-lad",\n  "title": "1cP-AL-LAD",\n  "dosage": {', truncated: true };

afterEach(() => {
  ui.locale = "en";
  Reflect.deleteProperty(HTMLElement.prototype, "scrollIntoView");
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

  it("reads the record name from an excerpt that is not valid JSON", () => {
    expect(previewRecordName(excerpt.json)).toBe("1cP-AL-LAD");
    expect(previewRecordName('{\n  "id": "lsd",\n  "dosage": {')).toBe("lsd");
  });
});

const downloads = { substances: true, effects: true, reports: true, glossary: true, molecules: true } as const;
const datasets = ["SubstanceIndex", "EffectIndex", "TripReports"];

it.each(["en", "zh-Hans", "hi"])("defaults archive downloads to %s", (locale) => {
  ui.locale = locale;
  render(<AboutArchivePreview previewSnapshots={[complete]} downloads={downloads} />);
  for (const name of datasets) {
    expect(screen.getByText(`${name}${locale === "en" ? "" : "." + locale}.json`)).toBeVisible();
  }
  expect(screen.getByRole("combobox").querySelector(":scope > div.flex > span.truncate")).toBeTruthy();
});

it("switches translated downloads and clears measurements and failures", async () => {
  ui.locale = "zh-Hans";
  Object.defineProperty(HTMLElement.prototype, "scrollIntoView", { configurable: true, value: vi.fn() });
  const request = vi.fn().mockImplementation(async () => new Response("{}", {
    headers: { "X-Open-Data-Bytes": "2", "X-Open-Data-Count": "42", "X-Open-Data-Revision": "a".repeat(64) },
  }));
  vi.stubGlobal("fetch", request);
  vi.stubGlobal("URL", class extends URL {
    static createObjectURL = () => "blob:example";
    static revokeObjectURL = vi.fn();
  });
  const files: string[] = [];
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
    files.push(this.download);
  });
  render(<AboutArchivePreview previewSnapshots={[complete]} downloads={downloads} />);
  const download = (filename: string) => screen.getByRole("button", { name: "Download " + filename });
  const first = download("SubstanceIndex.zh-Hans.json");
  fireEvent.click(first);
  expect(first).toHaveAttribute("aria-busy", "true");
  expect(first.querySelector(".animate-spin")).toBeTruthy();
  await screen.findByText("42 entries");
  expect(request).toHaveBeenCalledWith("/open-data/zh-Hans/SubstanceIndex.json");
  request.mockRejectedValueOnce(new Error("offline"));
  fireEvent.click(download("EffectIndex.zh-Hans.json"));
  await screen.findByText("Download failed. Please try again.");
  fireEvent.keyDown(screen.getByRole("combobox"), { key: "ArrowDown" });
  fireEvent.click(await screen.findByRole("option", { name: /हिन्दी/ }));
  expect(screen.queryByText("42 entries")).toBeNull();
  expect(screen.queryByText("Download failed. Please try again.")).toBeNull();
  for (const name of datasets) {
    fireEvent.click(download(name + ".hi.json"));
    expect(request).toHaveBeenCalledWith("/open-data/hi/" + name + ".json");
  }
  fireEvent.click(download("Glossary.json"));
  fireEvent.click(download("dosewiki-molecules.zip"));
  expect(request).toHaveBeenCalledWith("/open-data/Glossary.json");
  expect(request).toHaveBeenCalledWith("/dosewiki-molecules.zip");
  await waitFor(() => expect(files).toEqual(["SubstanceIndex.zh-Hans.json", ...datasets.map((name) => name + ".hi.json"), "Glossary.json", "dosewiki-molecules.zip"]));
});
