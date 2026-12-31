import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { getApprovedUiTranslationsDigest } from "../../lib/translation/uiCatalogPublication";

const publicationPath = "src/i18n/catalogPublication.json";
const publication: Record<string, { catalogDigest: string }> = JSON.parse(readFileSync(publicationPath, "utf8"));
const digests: Record<string, string> = {};
for (const [locale, metadata] of Object.entries(publication)) {
  const messages = JSON.parse(readFileSync(`content/i18n/messages/${locale}.json`, "utf8"));
  metadata.catalogDigest = getApprovedUiTranslationsDigest(messages);
  digests[locale] = metadata.catalogDigest;
}
writeFileSync(publicationPath, JSON.stringify(publication, null, 2) + "\n");
writeFileSync("src/i18n/catalogDigests.generated.json", JSON.stringify(digests, null, 2) + "\n");
for (const script of ["translate:ui:packs", "translate:ui:coverage"]) {
  execFileSync("bun", ["run", script, "--", "--write"], { stdio: "inherit" });
}
