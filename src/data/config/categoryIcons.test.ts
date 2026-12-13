import { expect, it } from "vitest";
import { DEFAULT_CATEGORY_ICON, getCategoryIcon, resolveCategoryIcon } from "./categoryIcons";

it.each(["Stimulant (mild)", "Stimulant (mild: short-acting)", "stimulant", "class:stimulant"])(
  "resolves %s consistently for editor validation and display",
  (label) => {
    expect(resolveCategoryIcon(label)).toBe("class:stimulant");
    expect(getCategoryIcon(label)).toBe("class:stimulant");
  },
);

it("distinguishes unknown editor input from an explicit layers icon", () => {
  expect(resolveCategoryIcon("unknown:stimulant")).toBeUndefined();
  expect(getCategoryIcon("unknown:stimulant")).toBe(DEFAULT_CATEGORY_ICON);
  expect(resolveCategoryIcon(DEFAULT_CATEGORY_ICON)).toBe(DEFAULT_CATEGORY_ICON);
});
