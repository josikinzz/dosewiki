import { parseArgs } from "node:util";

import { guardTarget } from "../postgres/targetGuard";
import { resolvePostgresTarget } from "../lib/data-client.ts";
import { retranslationCandidates, planDateRepairs } from "./date-repair-plan.mjs";
import { dateLocaleOf } from "./dates.mjs";
import { protectModelTokens, sendBatch } from "./engine.mjs";
import { buildBatchPrompt } from "./locales.mjs";
import { isBlocking, parseModelJson, validateSegment } from "./validate.mjs";

const { values } = parseArgs({
  args: process.argv.slice(2),
  options: {
    locale: { type: "string", default: "zh-Hans" },
    limit: { type: "string", default: "5" },
    target: { type: "string" },
    "allow-remote": { type: "boolean", default: false },
    help: { type: "boolean", default: false },
  },
});

if (values.help) {
  console.log(`Usage: translate:date-token-trial --target <postgres-url> [--locale <zh-Hans|ru>] [--limit <n>] [--allow-remote]
Reads the stored paragraphs left for retranslation by translate:repair-dates (a scrambled date that the repair
could not fix), and for the first --limit of them prints the English source, the segment as the model receives it
with its dates replaced by {{DWDATE...}} tokens, the model's raw output, the rendered result after the tokens are
restored, and the validator verdict. With OPENROUTER_API_KEY set it calls the live model once per paragraph (no
retries); without it, it stops after printing the tokenised segments. It only reads the database and never writes.`);
  process.exit(0);
}

const { url: target } = resolvePostgresTarget({ argv: process.argv.slice(2), env: process.env, explicitOnly: true });
if (!target) throw new Error("Pass --target <postgres-url> or set TARGET_POSTGRES_URL");
guardTarget(target, values["allow-remote"]);
if (!dateLocaleOf(values.locale)) throw new Error("--locale must be zh-Hans or ru: only those languages have a date check");
const limit = Number(values.limit);
if (!Number.isInteger(limit) || limit < 1) throw new Error("--limit must be a positive integer");

process.env.DATA_BACKEND = "postgres";
process.env.DATA_WRITES_FROZEN = "1";
process.env.POSTGRES_POOLED_URL = target;
delete process.env.POSTGRES_DIRECT_URL;

const [{ getPostgresClient }, { getPublicDataReadAdapter }, { buildCoverageInventory }, live] = await Promise.all([
  import("../../lib/postgres/runtime/backend"),
  import("../../lib/data/publicData.reads"),
  import("../../lib/translation/translationCoverage"),
  import("../../lib/translation/liveTranslation"),
]);

try {
  const inventory = await buildCoverageInventory(getPublicDataReadAdapter());
  const safety = new Set<string>();
  const shown = new Set<string>();
  for (const record of inventory.records) {
    for (const segment of record.segments) if (segment.contextClass === "safety") safety.add(segment.hash);
    for (const unit of record.units) shown.add(unit.hash);
  }
  const rows = await getPostgresClient().sql<{ hash: string; source: string; target: string }>(
    'SELECT "hash", "source", "target" FROM "translationSegments" WHERE "locale" = $1 AND "hash" = ANY($2::text[]) ORDER BY "hash"',
    [values.locale, [...shown]],
  );
  const plan = planDateRepairs({ locale: values.locale, rows });
  const chosen = retranslationCandidates(plan).slice(0, limit);
  const byHash = new Map(rows.map((row) => [row.hash, row]));
  const context = await live.loadTranslationContext(values.locale);
  const apiKey = process.env.OPENROUTER_API_KEY;
  console.log(`${retranslationCandidates(plan).length} paragraph(s) left for retranslation in ${values.locale}; trying ${chosen.length}. Model ${live.TRANSLATION_MODEL}${apiKey ? "" : " (OPENROUTER_API_KEY is not set: no model call)"}.`);
  let passed = 0;
  for (const entry of chosen) {
    const row = byHash.get(entry.hash)!;
    const contextClass = safety.has(row.hash) ? "safety" : "prose";
    const protectedSource = protectModelTokens(row.source, { locale: context.locale });
    console.log(`\n== ${row.hash} (${entry.outcome}, ${contextClass})`);
    console.log(`Source     ${JSON.stringify(row.source)}`);
    console.log(`Stored     ${JSON.stringify(row.target)}`);
    console.log(`Tokenised  ${JSON.stringify(protectedSource.source)}`);
    if (!apiKey) continue;
    const userMessage = buildBatchPrompt(context.locale, [{ id: "s0", source: protectedSource.source, originalSource: row.source, contextClass } as { id: string; source: string; contextClass: string }], {
      glossary: context.glossary, glosses: context.glosses, kinds: context.kinds, uses: context.uses, styleGuide: context.styleGuide ?? null,
    });
    const response = await sendBatch({ locale: context.locale, model: live.TRANSLATION_MODEL, apiKey, userMessage });
    const parsed = parseModelJson(response.content);
    const raw = parsed.ok && typeof parsed.value.s0 === "string" ? parsed.value.s0 : null;
    console.log(`Model      ${JSON.stringify(raw ?? response.content)}`);
    if (raw === null) {
      console.log("Verdict    unparsable output");
      continue;
    }
    const rendered = protectedSource.restore(raw);
    const { defects } = validateSegment({ source: row.source, target: rendered, locale: context.locale, glossary: context.glossary, glossaryUses: context.uses, glossaryKinds: context.kinds });
    if (!isBlocking(defects)) passed += 1;
    console.log(`Rendered   ${JSON.stringify(rendered)}`);
    console.log(`Verdict    ${isBlocking(defects) ? "blocked" : "accepted"}${defects.length ? ` (${defects.join(", ")})` : ""}; tokens ${response.usage.promptTokens} prompt + ${response.usage.completionTokens} completion`);
  }
  if (apiKey) console.log(`\n${passed} of ${chosen.length} accepted by the validator on the first attempt.`);
} finally {
  await getPostgresClient().end();
}
