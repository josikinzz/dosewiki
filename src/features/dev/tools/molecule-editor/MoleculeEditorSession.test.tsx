// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { createRef } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { draftMoleculeImageUrl } from "@/features/dev/components/articlePreviewModel";
import { EFFECT_INDEX_MOLECULE_PALETTES } from "@/data/mappings/moleculePalette";
import { MoleculeEditorSession, type MoleculeEditorSessionProps } from "./MoleculeEditorSession";
import { readMoleculeOverride, readMoleculeTemplate } from "./moleculeEditorRequests";
import { renderMoleculeSvg } from "./renderMoleculeSvg";
import { CLASS_STRUCTURES } from "./classStructures";
import { MoleculeEditorTab } from "./MoleculeEditorTab";
import { MoleculeIdlePane } from "./MoleculeEditorWorkbench";

vi.setConfig({ testTimeout: 15_000 });

const metadata = vi.hoisted(() => ({
  data: [{ slug: "caffeine", source: "seeded" }],
  error: null as string | null,
  retry: vi.fn(),
}));
vi.mock("./useOcl", () => ({ useOcl: () => ({ ocl: engines.ocl }) }));
vi.mock("./useRdkit", () => ({ useRdkit: () => ({ rdkit: engines.rdkit }) }));
vi.mock("@/hooks/useEditorRead", () => ({
  useEditorReadState: () => metadata,
  useEditorRead: () => undefined,
  useInvalidateEditorReads: () => vi.fn(),
}));
vi.mock("../../pages/DevCommandPalette", () => ({ useModifierKeyLabel: () => "Ctrl+S" }));
vi.mock("./MoleculeArticlePreview", () => ({ MoleculeArticlePreview: () => null }));
vi.mock("./useMoleculeSourceRead", () => ({
  useMoleculeSourceReadState: () => ({ data: { smiles: "original" }, error: null }),
}));
vi.mock("./useMoleculePickerRead", () => ({
  useMoleculePickerReadState: () => ({
    data: [{ slug: "caffeine", title: "Caffeine", hasOverride: true }],
    error: null, retry: vi.fn(),
  }),
}));
vi.mock("./moleculeEditorRequests", async (original) => ({
  ...await original<typeof import("./moleculeEditorRequests")>(),
  readMoleculeOverride: vi.fn(),
  readMoleculeTemplate: vi.fn(),
  readMoleculeTemplateList: async () => [],
}));
vi.mock("./smilesToMolblock", () => ({
  smilesToMolblock: async (text: string) => text === "invalid" ? null : text,
}));
vi.mock("./OclEditor", () => ({
  OclEditor: ({ onChange, onBoldBondsChange }: {
    onChange: (text: string) => void;
    onBoldBondsChange: (bonds: number[]) => void;
  }) => (
    <>
      <button onClick={() => onChange("redrawn")}>Redraw</button>
      <button onClick={() => onChange("changed")}>Change molecule</button>
      <button onClick={() => onBoldBondsChange([2])}>Bold bond</button>
    </>
  ),
}));
vi.mock("./renderMoleculeSvg", () => ({
  renderMoleculeSvg: vi.fn((_, mol, _labels, bonds) =>
    `<svg data-mol="${mol}" data-bonds="${bonds}"><path stroke="#f0abfc"/></svg>`),
}));

const saved = {
  slug: "caffeine", updatedAt: "2026-01-01T00:00:00Z",
  molblock: "original", svg: '<svg><path stroke="#f0abfc"/></svg>',
};
const post = vi.fn();
const engines = {
  ocl: { Molecule: { fromMolfile: (block: string) => ({ toMolfile: () => block }) } },
  rdkit: {
    get_mol: (text: string) => ({
      get_inchi: () => text === "redrawn" ? "original" : text,
      get_smiles: () => text,
      get_molblock: () => "generic",
    }),
  },
  oclError: null, rdkitError: null,
} as unknown as MoleculeEditorSessionProps["engines"];

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("fetch", post.mockResolvedValue({ ok: true, status: 200, json: async () => ({}) }));
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  vi.mocked(readMoleculeOverride).mockResolvedValue(saved);
  vi.mocked(readMoleculeTemplate).mockResolvedValue(null);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  metadata.error = null;
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

async function open(mode: MoleculeEditorSessionProps["mode"] = "substances") {
  const onDirtyChange = vi.fn();
  await act(async () => {
    render(<MoleculeEditorSession
      mode={mode} selected={mode === "classes" ? CLASS_STRUCTURES[0].key : mode === "templates" ? "morphinan" : "caffeine"}
      listRecord={null} listLoading={false} onClose={vi.fn()} onBackToList={vi.fn()}
      titleRef={createRef()} onDirtyChange={onDirtyChange} engines={engines}
      fineRotation onFineRotationChange={vi.fn()} loadTimedOut={false}
      molecules={[{ slug: "caffeine", title: "Caffeine", hasOverride: true }]}
      classTemplates={[]} importableMolecules={[]} overrideSet={new Set()}
    />);
  });
  await finishCheck();
  return onDirtyChange;
}
async function finishCheck() {
  await act(() => vi.advanceTimersByTimeAsync(120));
}
function click(name: string | RegExp) {
  fireEvent.click(screen.getByRole("button", { name }));
}
function shortcut() {
  fireEvent.keyDown(window, { ctrlKey: true, key: "s" });
}

it("blocks immediate shortcut and button saves, ties the typed name to the edit, and sends the reviewed SVG once", async () => {
  await open();
  click("Redraw");
  await finishCheck();
  expect(screen.getByText("Same molecule")).toBeVisible();
  expect(screen.getByRole("button", { name: /Save depiction/ })).toBeEnabled();
  act(() => {
    click("Change molecule");
    shortcut();
  });
  expect(screen.getByText("Checking")).toBeVisible();
  expect(screen.queryByText("Same molecule")).toBeNull();
  expect(screen.getByRole("button", { name: /Save depiction/ })).toBeDisabled();
  expect(screen.queryByRole("dialog")).toBeNull();
  await finishCheck();
  shortcut();
  expect(screen.queryByRole("dialog")).toBeNull();
  const name = /Type Caffeine/;
  fireEvent.change(screen.getByLabelText(name), { target: { value: "Caffeine" } });
  click("Bold bond");
  shortcut();
  expect(screen.queryByRole("dialog")).toBeNull();
  await finishCheck();
  expect(screen.getByLabelText(name)).toHaveValue("");
  fireEvent.change(screen.getByLabelText(name), { target: { value: "Caffeine" } });
  shortcut();
  const dialog = within(screen.getByRole("dialog"));
  const renders = vi.mocked(renderMoleculeSvg).mock.results;
  const svg = renders[renders.length - 1].value;
  const figures = dialog.getAllByRole("presentation");
  expect(figures.map((img) => img.getAttribute("src"))).toEqual([
    draftMoleculeImageUrl(saved.svg, "dark"), draftMoleculeImageUrl(svg, "dark"),
  ]);
  expect(post).not.toHaveBeenCalled();
  vi.mocked(renderMoleculeSvg).mockClear();
  await act(async () => fireEvent.click(dialog.getByRole("button", { name: "Publish changed chemistry" })));
  expect(post).toHaveBeenCalledTimes(1);
  expect(JSON.parse(post.mock.calls[0][1].body)).toEqual({
    slug: "caffeine", molblock: "changed", boldBonds: [2], svg,
    smiles: "original", expectedUpdatedAt: saved.updatedAt,
  });
  expect(renderMoleculeSvg).not.toHaveBeenCalled();
});

it("opens automatic layouts clean, keeps invalid SMILES on the field, and accepts deliberate imports", async () => {
  vi.mocked(readMoleculeOverride).mockResolvedValue(null);
  const dirty = await open();
  expect(dirty).toHaveBeenLastCalledWith(false);
  expect(screen.getByText(/Edit the automatic layout/)).toBeVisible();
  const field = screen.getByLabelText("SMILES to load into the canvas");
  fireEvent.change(field, { target: { value: "invalid" } });
  await act(async () => click("Load SMILES"));
  expect(field).toHaveValue("invalid");
  expect(field).toHaveAttribute("aria-invalid", "true");
  expect(field).toHaveAccessibleDescription(/Check atom symbols/);
  fireEvent.change(field, { target: { value: "redrawn" } });
  expect(field).not.toHaveAttribute("aria-invalid");
  await act(async () => click("Load SMILES"));
  await finishCheck();
  expect(dirty).toHaveBeenLastCalledWith(true);
  expect(screen.getByRole("button", { name: /Save depiction/ })).toBeEnabled();
  click("Discard changes");
  await act(async () => click("Discard and revert"));
  await finishCheck();
  expect(dirty).toHaveBeenLastCalledWith(false);
  expect(post).not.toHaveBeenCalled();
});

it("compares imported class chemistry against the persisted drawing", async () => {
  const dirty = await open("classes");
  expect(dirty).toHaveBeenLastCalledWith(false);
  fireEvent.change(screen.getByLabelText("SMILES to load into the canvas"), { target: { value: "changed" } });
  await act(async () => click("Load SMILES"));
  await finishCheck();
  expect(dirty).toHaveBeenLastCalledWith(true);
  expect(screen.getByText("Molecule changed")).toBeVisible();
  expect(screen.getByRole("button", { name: /Publish changed chemistry/ })).toBeDisabled();
  expect(screen.getByLabelText(/Type .* to publish/)).toBeVisible();
  click("Revert to saved");
  await act(async () => click("Discard and revert"));
  await finishCheck();
  expect(dirty).toHaveBeenLastCalledWith(false);
  expect(screen.getByText("Same molecule")).toBeVisible();
});

it("keeps template saves private and Apply separate", async () => {
  vi.mocked(readMoleculeTemplate).mockResolvedValue({ classKey: "morphinan", molblock: "original", updatedAt: 1 });
  await open("templates");
  expect(screen.getByText(/Private template preview/)).toBeVisible();
  expect(screen.queryByText(/publishes/)).toBeNull();
  click("Redraw");
  await finishCheck();
  expect(screen.getByRole("button", { name: "Apply to class" })).toBeDisabled();
  await act(async () => click(/Save template/));
  expect(post).toHaveBeenCalledTimes(1);
  expect(post.mock.calls[0][0]).toBe("/api/dev/molecule-class-template");
  expect(screen.getByRole("button", { name: "Apply to class" })).toBeEnabled();
});

it.each(["substances", "classes"] as const)("states the same removal outcome in %s before and after confirmation", async (mode) => {
  await open(mode);
  click("Redraw");
  const outcome = mode === "classes" ? /class page returns to its generic layout/ : /article shows no structure/;
  expect(screen.getByText(outcome)).toBeVisible();
  click("Remove override");
  const dialog = within(screen.getByRole("dialog"));
  expect(dialog.getByText(outcome)).toHaveTextContent("discards your unsaved edits");
  await act(async () => fireEvent.click(dialog.getByRole("button", { name: "Remove override" })));
  expect(post.mock.calls[0][1].method).toBe("DELETE");
  expect(screen.getByText(/depiction removed/)).toHaveTextContent(outcome);
});

it("describes the class filter without promising an article preview", () => {
  render(<MoleculeIdlePane mode="classes" loading={false} />);
  expect(screen.getByText(/Not saved lists classes/)).toBeVisible();
  expect(screen.queryByText(/article/)).toBeNull();
});

it("keeps all article preview inks including R groups above 4.5:1 on the backing", () => {
  const { surface, ...inks } = EFFECT_INDEX_MOLECULE_PALETTES.dark;
  const luminance = (hex: string) => [0.2126, 0.7152, 0.0722].reduce((sum, weight, i) => {
    const c = parseInt(hex.slice(1 + 2 * i, 3 + 2 * i), 16) / 255;
    return sum + weight * (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  }, 0);
  for (const ink of Object.values(inks)) {
    expect((luminance(ink) + 0.05) / (luminance(surface) + 0.05)).toBeGreaterThanOrEqual(4.5);
  }
});


it("withholds unknown depiction counts and retries failed override metadata", async () => {
  metadata.error = "Read failed";
  await act(async () => { render(<MoleculeEditorTab />); });
  expect(screen.getByText(/Depiction status unavailable/)).toBeVisible();
  expect(screen.getByRole("button", { name: /Edited, not loaded/ })).toBeDisabled();
  click("Try again");
  expect(metadata.retry).toHaveBeenCalledOnce();
});

it("reveals a deep-linked row inside the list and keeps focus in the editor", async () => {
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
    if (this.hasAttribute("aria-current")) return new DOMRect(0, 600, 300, 60);
    return new DOMRect(0, 0, 300, 300);
  });
  await act(async () => { render(<MoleculeEditorTab initialSlug="substances/caffeine" />); });
  const row = screen.getByRole("button", { name: /Caffeine.*Editing/ });
  expect(row.closest('[tabindex="-1"]')?.scrollTop).toBe(480);
  expect(screen.getByRole("heading", { name: "Editing Caffeine" })).toHaveFocus();
});

it("rejects a superseded publication dialog", async () => {
  await open();
  const change = screen.getByRole("button", { name: "Change molecule" });
  click("Redraw");
  await finishCheck();
  click(/Save depiction/);
  fireEvent.click(change);
  await finishCheck();
  await act(async () => click("Publish depiction"));
  expect(screen.getByText(/Cancel and review the latest drawing/)).toBeVisible();
  expect(post).not.toHaveBeenCalled();
});

it.each([
  { status: 409, response: { conflict: { updatedBy: "Editor" } }, message: /Someone saved first/ },
  { status: 503, response: { code: "DATA_WRITES_FROZEN" }, message: /Writes are paused/ },
])("keeps the reviewed edit on a $status refusal", async ({ status, response, message }) => {
  post.mockResolvedValueOnce({ status, ok: false, json: async () => response });
  const dirty = await open();
  click("Redraw");
  await finishCheck();
  shortcut();
  await act(async () => click("Publish depiction"));
  expect(screen.getByRole("alert")).toHaveTextContent(message);
  expect(dirty).toHaveBeenLastCalledWith(true);
  if (status === 409) expect(screen.getByRole("button", { name: "Load the latest version" })).toBeEnabled();
});

it("retains the invalid scaffold and explains how to fix it at template initialization", async () => {
  await open("templates");
  const input = screen.getByLabelText("Template scaffold SMILES");
  fireEvent.change(input, { target: { value: "invalid" } });
  await act(async () => click("Use SMILES"));
  expect(input).toHaveValue("invalid");
  expect(input).toHaveAccessibleDescription(/Check atom symbols/);
  expect(input).toHaveAttribute("aria-invalid", "true");
});

it("keeps an identical import clean and treats a different automatic layout as a replacement", async () => {
  vi.mocked(readMoleculeOverride).mockResolvedValue({ ...saved, molblock: "redrawn" });
  const dirty = await open();
  fireEvent.change(screen.getByLabelText("SMILES to load into the canvas"), { target: { value: "redrawn" } });
  await act(async () => click("Load SMILES"));
  await finishCheck();
  expect(dirty).toHaveBeenLastCalledWith(false);
  await act(async () => click("Revert to auto"));
  await finishCheck();
  expect(dirty).toHaveBeenLastCalledWith(true);
  expect(screen.getByRole("button", { name: /Save depiction/ })).toBeEnabled();
  expect(post).not.toHaveBeenCalled();
});
