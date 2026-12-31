import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { getApprovedUiTranslationsDigest } from "../../lib/translation/uiCatalogPublication";
import coverage from "./catalogCoverage.generated.json";
import digests from "./catalogDigests.generated.json";
import publication from "./catalogPublication.json";
import { CLIENT_MESSAGE_LOCALES } from "./routeMessagePacks";

it("publishes complete catalogs with matching client digests", () => {
  const locales = [...CLIENT_MESSAGE_LOCALES].sort();
  for (const manifest of [publication, coverage, digests]) expect(Object.keys(manifest).sort()).toEqual(locales);
  for (const locale of locales) {
    const messages = JSON.parse(readFileSync(`content/i18n/messages/${locale}.json`, "utf8"));
    expect(publication[locale].catalogDigest, locale).toBe(getApprovedUiTranslationsDigest(messages));
    expect(digests[locale], locale).toBe(publication[locale].catalogDigest);
    expect(coverage[locale].total, locale).toBeGreaterThan(0);
    expect(coverage[locale].translated, locale).toBe(coverage[locale].total);
  }
});
