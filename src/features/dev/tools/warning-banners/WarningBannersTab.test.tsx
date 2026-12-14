// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { WarningBannerPreset } from "@/data/substanceWarningBanners";
import { WarningBannersTab } from "./WarningBannersTab";

vi.setConfig({ testTimeout: 15_000 });

vi.mock("@/features/dev/pages/DevToolSection", () => ({
  DevToolSection: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/features/dev/pages/DevCommandPalette", () => ({ useModifierKeyLabel: () => "Ctrl+S" }));
vi.mock("@/hooks/useEditorRead", () => ({
  useEditorReadState: () => ({ data: { iconSize: 44 } }),
  useInvalidateEditorReads: () => vi.fn(),
}));
vi.mock("@/features/dev/components/writeFreeze", () => ({ useWriteFreeze: () => ({ frozen: false }) }));
vi.mock("@/features/dev/components/ArticlePreviewFrame", () => ({
  ArticlePreviewFrame: () => <div>Article preview</div>,
}));
vi.mock("../home/homeParts", () => ({ LINK_LIST_CLASS: "", RowSkeletons: () => null }));

function preset(key: string, tone: WarningBannerPreset["tone"], enabledSlugs: string[], enabled = true) {
  return {
    key, tone, enabledSlugs, enabled, headline: key + " headline", icon: "lucide:wind",
    severityLabel: "Custom", points: ["Details"], baseHash: key + "-hash",
  };
}

const presets = [
  preset("opioid-respiratory", "danger", ["diazepam"]),
  preset("benzo-tolerance", "caution", ["diazepam"]),
  preset("nbome-potency", "unsafe", []),
  preset("serotonin-toxicity", "unsafe", ["mdma"], false),
];
const targets = ["Alcohol", "MDMA", "Diazepam"].map((title) => ({ title, slug: title.toLowerCase(), classes: [] }));

function setup(rows: WarningBannerPreset[] = presets, article: object | null = { title: "Article" }) {
  const writes: WarningBannerPreset[] = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    if (url.endsWith("/targets")) return Response.json({ items: targets });
    if (url.includes("/editor-library?")) return Response.json({ article });
    if (init?.method === "POST") {
      const body = JSON.parse(String(init.body));
      writes.push(body);
      return Response.json({ preset: body, baseHash: "next", changeId: body.changeId, enabledSlugs: body.enabledSlugs });
    }
    return Response.json({ presets: rows });
  }));
  render(<WarningBannersTab />);
  return writes;
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const button = (name: string | RegExp) => screen.getByRole("button", { name });
const tab = (name: RegExp) => fireEvent.click(screen.getByRole("tab", { name }));
const save = () => fireEvent.keyDown(window, { key: "s", ctrlKey: true });
const change = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });

async function openNew() {
  fireEvent.click(await screen.findByRole("button", { name: "New preset" }));
}

describe("Warning Banners", () => {
  it("stages only the new form's list and preserves it through saved enable, disable and Undo", async () => {
    const writes = setup();
    await openNew();
    change("Key", "my-warning");
    change("Find substances", "MDMA");
    fireEvent.click(button("Add MDMA to list"));
    expect(screen.queryByRole("dialog")).toBeNull();
    tab(/Coverage/);
    fireEvent.click(button(/^Alcohol/));
    fireEvent.click(button("Enable here: opioid-respiratory"));
    const add = await screen.findByRole("dialog");
    expect(add).toHaveTextContent("Add Alcohol to the opioid-respiratory list?");
    expect(writes).toHaveLength(0);
    fireEvent.click(within(add).getByRole("button", { name: "Add to list" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(writes[0]).toMatchObject({ key: "opioid-respiratory", enabledSlugs: ["alcohol", "diazepam"], baseHash: "opioid-respiratory-hash" });
    fireEvent.click(button("Disable on Alcohol · opioid-respiratory"));
    const remove = await screen.findByRole("dialog");
    expect(remove).toHaveTextContent("Remove Alcohol from the opioid-respiratory list?");
    fireEvent.click(within(remove).getByRole("button", { name: "Remove from list" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(writes[1]).toMatchObject({ key: "opioid-respiratory", enabledSlugs: ["diazepam"], baseHash: "next" });
    fireEvent.click(button("Undo"));
    await waitFor(() => expect(writes[2]).toMatchObject({ enabledSlugs: ["alcohol", "diazepam"] }));
    tab(/Presets/);
    expect(screen.getByLabelText("Key")).toHaveValue("my-warning");
    expect(button("Remove MDMA from my-warning")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Remove Alcohol/ })).toBeNull();
  });

  it("never lets an unnamed new preset capture a Coverage action", async () => {
    const writes = setup();
    await openNew();
    tab(/Coverage/);
    fireEvent.click(button(/^Alcohol/));
    fireEvent.click(button("Enable here: opioid-respiratory"));
    expect(await screen.findByRole("dialog")).toHaveTextContent("Add Alcohol to the opioid-respiratory list?");
    fireEvent.click(button("Cancel"));
    tab(/Presets/);
    expect(screen.getByLabelText("Key")).toHaveValue("");
    expect(screen.queryByRole("button", { name: /Remove Alcohol/ })).toBeNull();
    expect(writes).toHaveLength(0);
  });

  it("starts off and neutral, focuses Key before the preview and announces invalid shortcuts", async () => {
    setup();
    await openNew();
    const key = screen.getByLabelText("Key");
    expect(key).toHaveFocus();
    expect(key.compareDocumentPosition(screen.getByText("Article preview")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByRole("checkbox", { name: /Enabled/ })).not.toBeChecked();
    expect(document.querySelector('[aria-invalid="true"]')).toBeNull();
    expect(button("Publish preset")).toBeDisabled();
    save();
    expect(key).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByText(/Enter a key starting/).closest('[role="status"]')).toBeTruthy();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("shares validation with Ctrl+S and confirms valid copy with the resulting displacement", async () => {
    const writes = setup();
    fireEvent.click(await screen.findByRole("button", { name: /^nbome-potency/ }));
    change("Headline", " ");
    expect(button("Publish preset")).toBeDisabled();
    save();
    expect(screen.getByLabelText("Headline")).toHaveFocus();
    expect(screen.queryByRole("dialog")).toBeNull();
    change("Headline", "Changed");
    change("Icon", "missing:example");
    save();
    expect(screen.getByLabelText("Icon")).toHaveFocus();
    expect(screen.queryByRole("dialog")).toBeNull();
    change("Icon", "lucide:wind");
    fireEvent.click(screen.getByRole("checkbox", { name: /All substance articles/ }));
    expect(button("Publish preset")).toBeEnabled();
    save();
    const dialog = await screen.findByRole("dialog");
    expect(dialog).toHaveTextContent("After: Changed");
    expect(dialog).toHaveTextContent("Displaced by nbome-potency · benzo-tolerance");
    expect(dialog).toHaveTextContent("Proposed · opioid-respiratory → nbome-potency");
    expect(writes).toHaveLength(0);
  });

  it("distinguishes assigned and unassigned off presets and names displaced warnings", async () => {
    setup();
    fireEvent.click(await screen.findByRole("tab", { name: /Coverage/ }));
    fireEvent.click(button(/^MDMA/));
    expect(screen.getByText("Assigned · Off")).toBeInTheDocument();
    expect(button("Edit preset: serotonin-toxicity")).toBeEnabled();
    fireEvent.click(within(screen.getByRole("list", { name: "Substances" })).getByRole("button", { name: /^Diazepam/ }));
    fireEvent.click(button("Add to list: serotonin-toxicity"));
    expect(await screen.findByRole("dialog")).toHaveTextContent("Readers see no change");
    fireEvent.click(button("Cancel"));
    fireEvent.click(button("Enable here: nbome-potency"));
    const dialog = await screen.findByRole("dialog");
    expect(dialog).toHaveTextContent("Current · opioid-respiratory → benzo-tolerance");
    expect(dialog).toHaveTextContent("Displaced by nbome-potency · benzo-tolerance");
  });

  it("links a sitewide cap to the affected article and offers a scope review", async () => {
    setup([...presets, { ...preset("zz-sitewide", "caution", []), allSubstances: true }]);
    const row = (await screen.findByRole("button", { name: /^zz-sitewide/ })).closest("li")!;
    expect(row).toHaveTextContent("On · Sitewide");
    fireEvent.click(within(row).getByText(/Hidden by the cap/));
    fireEvent.click(within(row).getByRole("button", { name: /Diazepam/ }));
    expect(button("Review scope for zz-sitewide")).toBeInTheDocument();
    expect(button("Edit words for benzo-tolerance")).toBeInTheDocument();
    expect(screen.queryByText(/Live everywhere/)).toBeNull();
    fireEvent.click(button("Review scope for zz-sitewide"));
    expect(screen.getByRole("checkbox", { name: "Enabled" })).toHaveFocus();
  });

  it("uses the article citation exception for visible warnings, cap links and confirmations", async () => {
    const citation = preset("citation-system-overhaul", "danger", ["diazepam"]);
    setup([...presets, citation], { title: "Diazepam", body: "[citation-needed]" });
    fireEvent.click(await screen.findByRole("tab", { name: /Coverage/ }));
    fireEvent.click(within(screen.getByRole("list", { name: "Substances" })).getByRole("button", { name: /^Diazepam/ }));
    expect(await screen.findByText(/citation disclaimer replaces citation-system-overhaul/)).toBeInTheDocument();
    expect(screen.queryByText(/hidden by the cap/i)).toBeNull();
    fireEvent.click(button("Enable here: nbome-potency"));
    const dialog = await screen.findByRole("dialog");
    expect(dialog).toHaveTextContent("Current · opioid-respiratory → benzo-tolerance");
    expect(dialog).toHaveTextContent("Displaced by nbome-potency · benzo-tolerance");
    expect(dialog).not.toHaveTextContent("Unverified");
  });

  it("marks missing article data as unverified and covers both possible displacements", async () => {
    const citation = preset("citation-system-overhaul", "danger", ["diazepam"]);
    setup([...presets, citation], null);
    fireEvent.click(await screen.findByRole("tab", { name: /Coverage/ }));
    fireEvent.click(within(screen.getByRole("list", { name: "Substances" })).getByRole("button", { name: /^Diazepam/ }));
    expect(await screen.findByText(/Citation status unverified/)).toBeInTheDocument();
    fireEvent.click(button("Add to list: nbome-potency"));
    const dialog = await screen.findByRole("dialog");
    expect(dialog).toHaveTextContent("Unverified · without citation disclaimer");
    expect(dialog).toHaveTextContent("nbome-potency is hidden by the banner cap");
    expect(dialog).toHaveTextContent("Unverified · with citation disclaimer");
    expect(dialog).toHaveTextContent("Displaced by nbome-potency · benzo-tolerance");
  });
});
