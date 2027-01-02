#!/usr/bin/env bun

// Applies reviewed, exact-match text corrections to shared copy, the About page and library articles.
import { randomUUID } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

import { api } from "../../lib/postgres/runtime/api.ts";
import { enqueueTranslationJobs } from "../../lib/translation/segmentStore.ts";
import { prepareVCode } from "../../src/features/effects/vcode/editing.ts";
import { TRANSLATION_LOCALE_CODES } from "../../src/i18n/localeRegistry.mjs";
import { createDataClient } from "../lib/data-client.ts";
import { getFlagValue } from "../lib/data-ops-run-context.mjs";
import {
  authorizeProductionWrite,
  createProductionWriteCommand,
  printProductionWriteCommand,
  requireProductionWriteCredential,
} from "../lib/production-write-command.mjs";
import { applyReplacements, parseCorrectionPlan } from "./lib/textCorrections.ts";

const argv = process.argv.slice(2);
const command = createProductionWriteCommand({ operation: "apply-text-corrections", argv });
if (!command.targetUrl) throw new Error("Pass an explicit --target or TARGET_POSTGRES_URL.");
printProductionWriteCommand(command);
if (command.writeRequested) authorizeProductionWrite(command);

const planPath = getFlagValue(argv, "--plan");
const recoveryDir = getFlagValue(argv, "--recovery-dir");
if (!planPath || !recoveryDir) throw new Error("Pass --plan=<json file> and --recovery-dir=<directory>.");
const plan = parseCorrectionPlan(JSON.parse(readFileSync(planPath, "utf8")));

const { client } = createDataClient({ target: command.targetUrl });
const auth = { apiKey: requireProductionWriteCredential("editorArticleWrite").token };
const updatedBy = command.operation;
type PreparedCorrection = { label: string; before: unknown; after: string; write: () => Promise<{ revision: string | number }> };

async function prepare({ store, key, replacements }: (typeof plan)[number]): Promise<PreparedCorrection> {
  const label = `${store} ${key}`;
  const operationId = randomUUID();
  if (store === "copy") {
    const { document, revision } = await client.query(api.copyBlocks.getForEditor, { ...auth, key });
    if (!document || typeof document.body !== "string") throw new Error(`${label}: no stored text.`);
    const body = applyReplacements(label, document.body, replacements);
    const { flavor, kind, group } = document;
    return { label, before: document, after: body, write: () => client.mutation(api.copyBlocks.upsert, {
      ...auth, key, flavor, kind, body, label: document.label, group, updatedBy, expectedRevision: revision, operationId,
    }) };
  }
  if (store === "about") {
    const { about } = await client.query(api.siteConfig.getAboutForEditor, auth);
    if (!about || typeof about.aboutMarkdown !== "string") throw new Error(`${label}: no stored text.`);
    const aboutMarkdown = applyReplacements(label, about.aboutMarkdown, replacements);
    const { aboutSubtitle, founderProfileKeys, translationCredits, revision } = about;
    return { label, before: about, after: aboutMarkdown, write: () => client.mutation(api.siteConfig.saveAbout, {
      ...auth, aboutMarkdown, aboutSubtitle, founderProfileKeys, translationCredits, updatedBy, expectedRevision: revision, operationId,
    }) };
  }
  const article = await client.query(api.effectIndexArticles.getForEditor, { ...auth, slug: key });
  if (!article) throw new Error(`${label}: no such article.`);
  const body = applyReplacements(label, article.body_raw, replacements);
  if ((article.bodyFormat ?? "vcode") === "vcode") prepareVCode(body);
  const { history: _history, ...before } = article;
  return { label, before, after: body, write: () => client.mutation(api.effectIndexArticles.upsertArticle, {
    ...auth, slug: key, expectedRevision: article.baseRevision, operationId, intent: "publish", body_raw: body,
  }) };
}

// Every correction must still match its live record before any of them is written.
const prepared: PreparedCorrection[] = [];
for (const entry of plan) prepared.push(await prepare(entry));

mkdirSync(recoveryDir, { recursive: true });
const recoveryPath = path.join(recoveryDir, `text-corrections-${Date.now()}.json`);
writeFileSync(recoveryPath, `${JSON.stringify(prepared.map(({ label, before, after }) => ({ label, before, after })), null, 2)}\n`);
for (const [index, { label }] of prepared.entries()) console.log(`  ${label}: ${plan[index].replacements.length} replacement(s) match`);
console.log(`Recovery copy: ${recoveryPath}`);

if (command.dryRun) {
  console.log(`Dry run: ${prepared.length} record(s) would change; nothing was written.`);
} else {
  for (const { label, write } of prepared) console.log(`  wrote ${label} (revision ${(await write()).revision})`);
  const articles = plan.filter(({ store }) => store === "article").map(({ key }) => `library/${key}`);
  const { queued } = await enqueueTranslationJobs(TRANSLATION_LOCALE_CODES, articles);
  console.log(`Wrote ${prepared.length} record(s); queued ${queued} translation job(s). Release or refresh the public cache to show them.`);
}
await client.end?.();
process.exit(0);
