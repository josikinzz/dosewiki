// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { composite, contrastRatio, measureContrast } from "./contrast";
import { hexToRgba } from "@/features/theme-lab/colorUtils";

vi.mock("@/features/theme-lab/colorUtils", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/features/theme-lab/colorUtils")>();
  return { ...actual, parseColorToRgba: actual.hexToRgba };
});

afterEach(() => vi.restoreAllMocks());

it("composites foreground and background alpha before comparing luminance", () => {
  const black = hexToRgba("#000")!;
  const white = hexToRgba("#fff")!;
  expect(contrastRatio(black, white)).toBe(21);
  expect(contrastRatio(white, black)).toBe(21);
  expect(composite({ ...black, a: 0.5 }, white)).toEqual({ r: 127.5, g: 127.5, b: 127.5, a: 1 });
  expect(contrastRatio(black, black)).toBe(1);
});

it("uses computed font size, border backing, and flags indeterminate backgrounds", () => {
  const panel = document.createElement("div");
  const field = document.createElement("input");
  panel.append(field);
  const style = {
    opacity: "1",
    mixBlendMode: "normal",
    backgroundImage: "none",
    backgroundColor: "#ffffff80",
    color: "#777",
    borderTopColor: "#0008",
    backgroundClip: "border-box",
    fontSize: "16px",
  };
  vi.spyOn(window, "getComputedStyle").mockImplementation(
    (node) => (node === field ? style : { ...style, backgroundColor: "#fff" }) as CSSStyleDeclaration,
  );
  expect(measureContrast(field)).toMatchObject({
    threshold: 4.5,
    result: { back: "#ffffff", pass: false },
  });
  style.fontSize = "24px";
  expect(measureContrast(field)).toMatchObject({ threshold: 3, result: { pass: true } });
  expect(measureContrast(field, true)).toMatchObject({
    threshold: 3,
    result: { front: "#777777", pass: true },
  });
  style.backgroundImage = "linear-gradient(blue, red)";
  expect(measureContrast(field).result).toBeNull();
});
