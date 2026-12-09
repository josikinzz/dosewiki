#!/usr/bin/env bun
import { readFileSync, writeFileSync } from "node:fs";
import { slugify } from "../../src/utils/slug";

const inputPath = "data/substances/chemicalIndexManual.json";
const outputPath = "src/data/indexes/chemicalClassAliases.generated.json";

interface ManualChemicalClass {
  key: string;
  label: string;
  aliases?: string[];
}

const manual = JSON.parse(readFileSync(inputPath, "utf8")) as { classes: ManualChemicalClass[] };
const keys = manual.classes.map((cls) => cls.key);
const aliases: Record<string, string> = {};
for (const cls of manual.classes) {
  for (const value of [cls.key, cls.label, ...(cls.aliases ?? [])]) {
    const slug = slugify(value);
    if (slug && !Object.hasOwn(aliases, slug)) {
      aliases[slug] = cls.key;
    }
  }
}

const content = `${JSON.stringify({ keys, aliases }, null, 2)}\n`;
let current: string | null = null;
try {
  current = readFileSync(outputPath, "utf8");
} catch {}
if (current !== content) {
  if (process.argv.includes("--check")) {
    console.error(`${outputPath} is stale. Run bun run generate:chemical-class-aliases.`);
    process.exit(1);
  }
  writeFileSync(outputPath, content);
}
console.log(`${outputPath}: ${keys.length} classes, ${Object.keys(aliases).length} aliases, ${Buffer.byteLength(content)} bytes`);
