// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ThemeLab } from "./ThemeLab";
import { getThemeLabTheme, resetThemeLabTheme, setActiveEdits, setThemeLabOpen } from "./themeLabStore";
import { activeEdits } from "./themeLabTheme";

vi.setConfig({ testTimeout: 15_000 });

vi.mock("next/navigation", () => ({ useSelectedLayoutSegments: () => [] }));
vi.mock("@/context/ThemeContext", () => ({
  useTheme: () => ({
    colorScheme: "dark",
    colorSchemePreference: "system",
    visualStyle: "fun",
    surfaceChroma: 0,
    accentChroma: 1,
    fontPreference: "standard",
  }),
}));
vi.mock("./presetBaselines", () => ({
  getThemeBaselines: () => ({
    dark: { "--theme-body-bg": "#111111", "--theme-page-start": "#222222" },
    light: {},
  }),
}));
vi.mock("./colorUtils", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./colorUtils")>();
  return { ...actual, parseColorToRgba: actual.hexToRgba };
});

const saved = {
  dark: { "--theme-body-bg": "#112233", "--theme-page-start": "#445566" },
  light: { "--theme-body-bg": "#ffffff" },
};
const edits = () => activeEdits(getThemeLabTheme());
const copyButton = () => screen.getByRole("button", { name: "Copy token overrides" });

beforeEach(() => {
  setThemeLabOpen(true);
  setActiveEdits(saved);
});
afterEach(() => {
  cleanup();
  setThemeLabOpen(false);
  resetThemeLabTheme();
  vi.restoreAllMocks();
});

describe("Theme Lab dock", () => {
  it("keeps the next swatch and export reachable through keyboard and pointer edits", async () => {
    const user = userEvent.setup();
    const write = vi.spyOn(navigator.clipboard, "writeText").mockResolvedValue();
    render(<ThemeLab />);
    expect(screen.getByText(/System · Dark/)).toBeVisible();
    const first = screen.getByRole("button", { name: /^Page background/ });
    await user.click(first);
    expect(first).toHaveAttribute("aria-expanded", "true");
    const hex = screen.getByLabelText("Hex");
    fireEvent.change(hex, { target: { value: "#fffzzz" } });
    fireEvent.blur(hex);
    expect(hex).toBeInvalid();
    expect(hex).toHaveAccessibleDescription(/3 or 6 hex digits/);
    fireEvent.change(hex, { target: { value: "#123456" } });
    const next = screen.getByRole("button", { name: /^Page gradient: top/ });
    next.focus();
    await user.keyboard("{Enter}");
    expect(next).toHaveFocus();
    expect(first).toHaveAttribute("aria-expanded", "false");
    expect(screen.getByLabelText("Hex")).toHaveValue("#445566");
    await user.tab();
    expect(screen.getByLabelText("Saturation and brightness")).toHaveFocus();
    await user.keyboard("{ArrowUp}");
    expect(edits().dark["--theme-page-start"]).not.toBe("#445566");
    await user.click(screen.getByText("Done"));
    expect(next).toHaveFocus();
    expect(screen.queryByLabelText("Hex")).toBeNull();
    await user.click(copyButton());
    expect(JSON.parse(write.mock.calls[0][0])).toEqual({ themeLab: 1, look: "fun", overrides: edits() });
    expect(screen.getByText(/Dark 2 · Light 1/)).toBeVisible();
  });

  it("keeps the original alpha through a six-digit edit and resets one token immediately", async () => {
    const user = userEvent.setup();
    render(<ThemeLab />);
    await user.click(screen.getByRole("button", { name: /^Page background/ }));
    const hex = screen.getByLabelText("Hex");
    await user.clear(hex);
    await user.type(hex, "#aabbcc");
    expect(edits().dark["--theme-body-bg"]).toBe("#aabbcc");
    await user.click(screen.getByText("Reset this token"));
    expect(edits().dark["--theme-body-bg"]).toBeUndefined();
    expect(screen.getByText("Reset this token")).toBeDisabled();
    await user.click(screen.getByText("Undo"));
    expect(edits().dark["--theme-body-bg"]).toBe("#aabbcc");
  });

  it("protects the current style from a draft for another style", async () => {
    const user = userEvent.setup();
    render(<ThemeLab />);
    await user.click(screen.getByText("Advanced"));
    fireEvent.change(screen.getByLabelText("JSON"), {
      target: { value: '{"look":"pro","overrides":{"dark":{}}}' },
    });
    await user.click(screen.getByText("Apply JSON"));
    expect(screen.getByRole("alert")).toHaveTextContent("Switch to Clinical");
    expect(edits()).toEqual(saved);
  });

  it("confirms a scoped reset, disables empty resets and undoes the operation", async () => {
    const user = userEvent.setup();
    render(<ThemeLab />);
    await user.click(screen.getByText("Advanced"));
    await user.click(screen.getByText("Reset Vivid Dark (2)"));
    const dialog = screen.getByRole("dialog", { name: "Reset 2 token overrides?" });
    expect(dialog).toHaveTextContent("Vivid · Dark 2");
    expect(edits()).toEqual(saved);
    await user.click(within(dialog).getByText("Cancel"));
    expect(edits()).toEqual(saved);
    await user.click(screen.getByText("Reset Vivid Dark (2)"));
    await user.click(screen.getByText("Reset overrides"));
    expect(edits()).toEqual({ dark: {}, light: saved.light });
    expect(screen.getByText("Reset Vivid Dark (0)")).toBeDisabled();
    await user.click(screen.getByText("Undo"));
    expect(edits()).toEqual(saved);
    await user.click(screen.getByText("Reset Vivid Dark and Light (3)"));
    await user.click(screen.getByText("Reset overrides"));
    expect(screen.getByText("Reset Vivid Dark and Light (0)")).toBeDisabled();
    await user.click(screen.getByText("Undo"));
    expect(edits()).toEqual(saved);
  });

  it("reviews included schemes before import and restores the prior overrides", async () => {
    const user = userEvent.setup();
    render(<ThemeLab />);
    await user.click(screen.getByText("Advanced"));
    const draft = screen.getByLabelText("JSON");
    fireEvent.change(draft, { target: { value: '{"dark":{"--theme-body-bg":"#abcdef"}}' } });
    await user.click(screen.getByText("Apply JSON"));
    expect(edits()).toEqual(saved);
    expect(screen.getByRole("dialog", { name: "Import 2 token overrides?" })).toHaveTextContent(
      "Vivid · Dark 2",
    );
    await user.click(screen.getByText("Apply import"));
    expect(edits()).toEqual({ dark: { "--theme-body-bg": "#abcdef" }, light: saved.light });
    await user.click(screen.getByText("Undo"));
    expect(edits()).toEqual(saved);
  });

  it.each([false, true])("offers a separate selected manual export, dirty draft = %s", async (dirty) => {
    const user = userEvent.setup();
    vi.spyOn(navigator.clipboard, "writeText").mockRejectedValue(new Error("blocked"));
    render(<ThemeLab />);
    if (dirty) {
      await user.click(screen.getByText("Advanced"));
      fireEvent.change(screen.getByLabelText("JSON"), { target: { value: "unfinished" } });
    }
    await user.click(copyButton());
    expect(screen.getByRole("alert")).toHaveTextContent("Clipboard blocked");
    const field = screen.getByLabelText<HTMLTextAreaElement>("Token overrides");
    expect(field).toHaveFocus();
    expect(field.readOnly).toBe(true);
    expect(field.selectionStart).toBe(0);
    expect(field.selectionEnd).toBe(field.value.length);
    expect(JSON.parse(field.value).overrides).toEqual(saved);
    await user.click(screen.getByText(dirty ? "Back to Advanced" : "Back to colors"));
    if (dirty) expect(screen.getByLabelText(/JSON/)).toHaveValue("unfinished");
    else expect(screen.queryByLabelText(/JSON/)).toBeNull();
  });
});
