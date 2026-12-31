import { readFileSync } from "node:fs";
import path from "node:path";
import { parse } from "postcss";
import { describe, expect, it } from "vitest";
import { isRtlLocale, localeDirection } from "./localeDirection";
import { formatMeasurementQuantity, localizeMeasurementUnitsInProse } from "./measurementUnits";

const repoRoot = path.resolve(__dirname, "../..");
const read = (relativePath: string) => readFileSync(path.join(repoRoot, relativePath), "utf8");

describe("foundational RTL guardrails", () => {
  it("resolves RTL direction for Arabic, Persian, Hebrew, and Urdu", () => {
    for (const locale of ["ar", "fa", "he", "ur", "ar-EG", "fa-IR"]) {
      expect(localeDirection(locale), locale).toBe("rtl");
      expect(isRtlLocale(locale), locale).toBe(true);
    }
    for (const locale of ["en", "zh-Hans", "ru", "de", "es"]) {
      expect(localeDirection(locale), locale).toBe("ltr");
      expect(isRtlLocale(locale), locale).toBe(false);
    }
  });

  it("wires localeDirection into all directional and portaled Radix UI wrappers", () => {
    const wrappers = [
      "src/components/ui/tabs.tsx",
      "src/components/ui/select.tsx",
      "src/components/ui/dropdown-menu.tsx",
      "src/components/ui/toggle-group.tsx",
      "src/components/ui/dialog.tsx",
      "src/components/ui/popover.tsx",
    ];
    for (const file of wrappers) {
      const source = read(file);
      expect(source, `${file} should import localeDirection`).toContain("localeDirection");
      expect(source, `${file} should pass dir derived from localeDirection`).toContain(
        "dir={dir ?? localeDirection(locale)}",
      );
    }
  });

  it("keeps range sliders and JSON code previews explicitly LTR", () => {
    for (const file of [
      "src/features/appearance/AppearanceAxes.tsx",
      "src/features/appearance/AppearancePanel.tsx",
      "src/features/effects/components/AudioReplicationPlayer.tsx",
      "src/features/replications/viewer/ViewerTransport.tsx",
    ]) {
      expect(read(file), `${file} should keep range slider LTR`).toContain('dir="ltr"');
    }

    const preview = read("src/components/pages/AboutArchivePreview.tsx");
    expect(preview).toContain('dir="ltr" lang="en"');
  });

  it("keeps script tracking at zero before restoring English text", () => {
    const css = parse(read("src/styles/font-type.css"));
    const declarations = (selector: string) => {
      const values = new Map<string, string>();
      css.walkRules((rule) => {
        if (!rule.selectors.includes(selector)) return;
        rule.walkDecls((decl) => {
          values.set(decl.prop, decl.value);
        });
      });
      return values;
    };

    for (const locale of ["ar", "ur", "hi", "he", "fa"]) {
      const styles = declarations(`[lang="${locale}"]`);
      expect(styles.get("letter-spacing"), locale).toBe("0");
      for (const role of ["display", "heading", "body", "label"]) {
        expect(styles.get(`--type-tracking-${role}`), locale).toBe("0");
      }
    }
    expect(declarations('[lang="hi"] [lang="en"]').get("--font-family-body")).toContain(
      "var(--font-body, Inter)",
    );
  });

  it("ships complete WOFF2 subsets for Arabic and Devanagari", () => {
    for (const script of ["arabic", "devanagari"]) {
      const family = `noto-sans-${script}`;
      const font = readFileSync(path.join(repoRoot, "public/fonts", family, `${family}-variable.woff2`));
      expect(font.toString("ascii", 0, 4)).toBe("wOF2");
      expect(font.readUInt32BE(8)).toBe(font.length);
    }
  });

  it("preserves foundational [dir=rtl] CSS rules for code, English spans, gradients, and mobile chips", () => {
    const fontCss = read("src/styles/font-type.css");
    expect(fontCss).not.toMatch(/^:lang\(fa\)\s*\{/m);
    expect(fontCss).toContain('[dir="rtl"] pre');
    expect(fontCss).toContain('[dir="rtl"] :is(pre, code, kbd, samp, .font-mono)');
    expect(fontCss).toContain('[dir="rtl"] [lang="en"]');
    expect(fontCss.indexOf('[dir="rtl"] [lang="en"]')).toBeLessThan(
      fontCss.indexOf('[dir="rtl"] :is(pre, code, kbd, samp, .font-mono)'),
    );

    const utilitiesCss = read("src/styles/utilities-theme.css");
    expect(utilitiesCss).toContain('[dir="rtl"] .theme-dose-tier-row [data-dose-tier]');
    expect(utilitiesCss).toContain('[dir="rtl"] .theme-plateau-tier-row [data-plateau-tier]');
    expect(utilitiesCss).toContain("direction: ltr;");

    const effectsCss = read("src/styles/article-effects.css");
    expect(effectsCss).toMatch(/\.theme-effects-masonry\s+\.theme-name-chip\s*\{[^}]*flex-shrink:\s*0/);
    expect(effectsCss).toMatch(/\.theme-effects-masonry\s+\.theme-name-chip\s*\{[^}]*max-width:\s*100%/);
  });

  it("applies BiDi numeric range isolation across all RTL locales", () => {
    for (const locale of ["he", "ur"]) {
      expect(formatMeasurementQuantity(locale, "10-20", "mg")).toBe("\u206610-20\u2069 mg");
      expect(localizeMeasurementUnitsInProse(locale, "3-7 days")).toBe("\u20663-7\u2069 days");
    }
    expect(formatMeasurementQuantity("ar", "10-20", "mg")).toBe("\u206610-20\u2069 ملغ");
    expect(localizeMeasurementUnitsInProse("ar", "3-7 days")).toBe("\u20663-7\u2069 أيام");
    expect(formatMeasurementQuantity("fa", "10-20", "mg")).toBe("\u206610-20\u2069 میلی‌گرم");
    expect(localizeMeasurementUnitsInProse("fa", "3-7 days")).toBe("\u20663-7\u2069 روز");
  });
});
