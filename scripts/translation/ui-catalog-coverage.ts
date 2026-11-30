import { readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { summarizeUiCatalogCoverage } from "../../lib/translation/uiCatalogCoverage";
import { UI_MESSAGE_SEEDS } from "../../src/i18n/uiMessageSeeds";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const inventoryPath = path.join(repoRoot, "src/i18n/uiWorkbenchInventory.generated.json");
const catalogDir = path.join(repoRoot, "content/i18n/messages");
export const UI_CATALOG_COVERAGE_PATH = path.join(repoRoot, "src/i18n/catalogCoverage.generated.json");

export async function renderUiCatalogCoverage(): Promise<string> {
  const inventory = JSON.parse(await readFile(inventoryPath, "utf8")) as Record<string, { catalogKey: string }>;
  const catalogs: Record<string, Record<string, string>> = {};
  for (const file of (await readdir(catalogDir)).filter((name) => name.endsWith(".json")).sort()) {
    const locale = file.slice(0, -".json".length);
    const compiled = JSON.parse(await readFile(path.join(catalogDir, file), "utf8")) as Record<string, string>;
    catalogs[locale] = { ...UI_MESSAGE_SEEDS[locale], ...compiled };
  }
  return `${JSON.stringify(summarizeUiCatalogCoverage(inventory, catalogs), null, 2)}\n`;
}

export async function writeUiCatalogCoverage(): Promise<void> {
  await writeFile(UI_CATALOG_COVERAGE_PATH, await renderUiCatalogCoverage());
}

if (import.meta.main) {
  const write = process.argv.includes("--write");
  const expected = await renderUiCatalogCoverage();
  if (write) {
    await writeFile(UI_CATALOG_COVERAGE_PATH, expected);
    console.log(`Wrote ${path.relative(repoRoot, UI_CATALOG_COVERAGE_PATH)}`);
  } else {
    const current = await readFile(UI_CATALOG_COVERAGE_PATH, "utf8").catch(() => "");
    if (current !== expected) {
      console.error(`${path.relative(repoRoot, UI_CATALOG_COVERAGE_PATH)} is out of date with the compiled UI catalogs. Run: bun run translate:ui:coverage --write`);
      process.exit(1);
    }
    console.log("UI catalog coverage summary matches the compiled catalogs.");
  }
}
