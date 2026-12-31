import { execFileSync } from "node:child_process";
import { open, readFile } from "node:fs/promises";
import { parseArgs } from "node:util";
import { resolveLocale } from "./locales.mjs";

const operation = "sweep-translation-segments";

export function compileSweepRules(rules) {
  if (!Array.isArray(rules) || !rules.length) throw new Error("Expected a nonempty rules array");
  const names = new Set();
  const fields = new Set(["name", "pattern", "flags", "replacement", "sourcePattern", "sourceFlags", "forbiddenResultPattern"]);
  return rules.map((rule) => {
    if (!rule || Object.entries(rule).some(([key, value]) => !fields.has(key) || typeof value !== "string")
      || !rule.name?.trim() || names.has(rule.name) || !rule.pattern || typeof rule.replacement !== "string"
      || (rule.sourceFlags && !rule.sourcePattern)) throw new Error("Invalid or duplicate sweep rule");
    names.add(rule.name);
    return {
      name: rule.name,
      match: new RegExp(rule.pattern, rule.flags ?? "gu"),
      replacement: rule.replacement,
      source: rule.sourcePattern ? new RegExp(rule.sourcePattern, rule.sourceFlags ?? "u") : null,
      forbidden: rule.forbiddenResultPattern ? new RegExp(rule.forbiddenResultPattern, "u") : null,
    };
  });
}

export function applySweepRules({ source, target }, rules) {
  let after = target;
  for (const rule of rules) {
    if (rule.source && !new RegExp(rule.source).test(source)) continue;
    after = after.replace(new RegExp(rule.match), rule.replacement);
  }
  return after;
}

export function validateSweepResults(results, rules) {
  for (const { hash, after } of results) {
    if (!after.trim()) throw new Error(`Empty result for ${hash}`);
    for (const rule of rules) {
      if (rule.forbidden?.test(after)) throw new Error(`Forbidden result for ${hash} (${rule.name})`);
    }
  }
}

async function writeChanges(client, changes, options, command) {
  const { authorizeProductionWrite } = await import("../lib/production-write-command.mjs");
  const { setTransactionTimeouts } = await import("../../lib/postgres/transactionTimeouts.ts");
  await import("../postgres/preload-server-only.ts");
  const { refreshLocalizedPublicationIndexes } = await import("../../lib/translation/publicationIndexStore.ts");
  const backup = await open(options["backup-out"], "wx", 0o600);
  try {
    for (const change of changes) await backup.writeFile(change.image + "\n");
    await backup.sync();
  } finally {
    await backup.close();
  }
  authorizeProductionWrite(command);
  await client.query("BEGIN");
  try {
    await setTransactionTimeouts(client);
    const now = Date.now();
    const updated = await client.query(`
      WITH changed AS (
        UPDATE public."translationSegments" s SET target = x.after, created_at = $4
        FROM unnest($1::text[], $2::text[], $3::text[]) AS x(hash, image, after)
        WHERE s.locale = $5 AND s.hash = x.hash AND to_jsonb(s)::text = x.image
        RETURNING s.locale, s.hash, s.source, s.model, s.prompt_version, s.target, x.image::jsonb->>'target' AS old_target
      )
      INSERT INTO public."translationSegmentHistory" (locale, hash, before_state, after_state, created_at)
      SELECT locale, hash, jsonb_build_object('source', source, 'target', old_target, 'model', model, 'promptVersion', prompt_version),
        jsonb_build_object('source', source, 'target', target, 'model', model, 'promptVersion', prompt_version), $4 FROM changed`,
    [changes.map((r) => r.hash), changes.map((r) => r.image), changes.map((r) => r.after), now, options.locale]);
    if (updated.rowCount !== changes.length) throw new Error("Segments changed after backup, refusing stale sweep");
    if (!options["skip-publication-index"]) {
      await refreshLocalizedPublicationIndexes(client, { segments: changes.map(({ hash }) => ({ locale: options.locale, hash })) });
    }
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  }
}

async function main() {
  const string = { type: "string" };
  const boolean = { type: "boolean" };
  const { values, tokens } = parseArgs({ tokens: true, options: {
    locale: string, rules: string, target: string, write: boolean, "dry-run": boolean, "allow-remote": boolean,
    "expected-deployment": string, "confirm-write": string, "backup-out": string, "skip-publication-index": boolean,
    "actor-email": string, "confirm-plan": string, "recovery-out": string,
  } });
  const names = tokens.map((token) => token.name);
  if (new Set(names).size !== names.length) throw new Error("Duplicate options are not permitted");
  const locale = resolveLocale(values.locale).code;
  if (!values.rules) throw new Error("Specify --rules=<path.json>");
  const rules = compileSweepRules(JSON.parse(await readFile(values.rules, "utf8")));
  const { authorizeProductionWrite, createProductionWriteCommand } = await import("../lib/production-write-command.mjs");
  const { guardTarget } = await import("../postgres/targetGuard.ts");
  const command = createProductionWriteCommand({ operation, loadsEnvLocal: false });
  if (command.backend !== "postgres" || !command.targetUrl) throw new Error("Set DATA_BACKEND=postgres and --target or TARGET_POSTGRES_URL");
  const url = new URL(command.targetUrl);
  if ([...url.searchParams.keys()].some((key) => key !== "sslmode")) throw new Error("Only sslmode target parameters are permitted");
  if (values.write) {
    authorizeProductionWrite(command);
    if (!values["backup-out"]) throw new Error("Writes require --backup-out");
    if (!values["skip-publication-index"] && (!values["actor-email"]?.trim() || !values["recovery-out"] || !/^[a-f0-9]{64}$/.test(values["confirm-plan"] ?? ""))) {
      throw new Error("Publication backfill requires --actor-email, --recovery-out and a reviewed --confirm-plan for the post-sweep state");
    }
  } else guardTarget(command.targetUrl, values["allow-remote"] ?? false);
  const { Client } = await import("pg");
  const client = new Client({ connectionString: command.targetUrl, connectionTimeoutMillis: 15000 });
  await client.connect();
  try {
    const database = (await client.query("SELECT current_database() AS name")).rows[0].name;
    if (database !== decodeURIComponent(url.pathname.slice(1))) throw new Error("Unexpected database");
    const { rows } = await client.query('SELECT hash, source, target, to_jsonb(s)::text AS image FROM public."translationSegments" s WHERE locale = $1 ORDER BY hash', [locale]);
    const changes = rows.flatMap((row) => {
      const after = applySweepRules(row, rules);
      return after === row.target ? [] : [{ ...row, after }];
    });
    console.log(JSON.stringify({ locale, matched: changes.length, samples: changes.slice(0, 5).map(({ hash, target, after }) => ({ hash, before: target, after })) }, null, 2));
    validateSweepResults(changes, rules);
    if (!values.write || !changes.length) return;
    await writeChanges(client, changes, values, command);
    console.log(`Committed ${changes.length} segments.`);
  } finally {
    await client.end();
  }
  if (!values["skip-publication-index"]) {
    execFileSync("bun", ["run", "translate:publication-index", "--", `--locale=${locale}`, "--write",
      `--expected-deployment=${command.expectedDeployment}`, "--confirm-write=backfill-localized-publication-index",
      ...["actor-email", "confirm-plan", "recovery-out"].map((key) => `--${key}=${values[key]}`),
    ], { stdio: "inherit", env: { ...process.env, TARGET_POSTGRES_URL: command.targetUrl } });
  }
}

if (import.meta.main) await main();
