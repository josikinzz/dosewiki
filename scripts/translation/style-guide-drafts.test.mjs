import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { parseStyleGuideDocument } from "../../lib/translation/styleGuideTypes";

const locales = ["ar", "cs", "de", "es", "fr", "hi", "ja", "ko", "nl", "pl", "pt", "ru", "zh-Hans"];

test.each(locales)("%s style guide round-trips as a review document", (locale) => {
  const file = new URL(`../../data/i18n/style-guides/${locale}.json`, import.meta.url);
  const draft = JSON.parse(readFileSync(file, "utf8"));
  const parsed = parseStyleGuideDocument(draft);
  expect(parsed).toStrictEqual(draft);
  expect(parsed.rules.length).toBeGreaterThanOrEqual(8);
  expect(parsed.rules.length).toBeLessThanOrEqual(14);
  expect(parsed.examples.length).toBeGreaterThanOrEqual(4);
  expect(parsed.examples.length).toBeLessThanOrEqual(6);
  for (const example of parsed.examples) expect(example.source).toBeTruthy();
});
