import { createHash, randomUUID } from "node:crypto";
import { closeSync, existsSync, mkdirSync, openSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { PGlite } from "@electric-sql/pglite";
import type { Pool } from "pg";
import type { Mock } from "vitest";

const MIGRATIONS = "lib/postgres/migrations";

const SNAPSHOTS = "node_modules/.cache/dosewiki-pglite";
const BUILD_WAIT_MS = 5_000;

function readMigrations() {
  return readdirSync(MIGRATIONS)
    .filter((name) => name.endsWith(".sql"))
    .sort()
    .map((name) => ({ name, sql: readFileSync(`${MIGRATIONS}/${name}`, "utf8") }));
}

function snapshotPath(migrations: ReturnType<typeof readMigrations>) {
  const hash = createHash("sha256").update(readFileSync("node_modules/@electric-sql/pglite/package.json"));
  for (const { name, sql } of migrations) hash.update(`\0${name}\0${sql}`);
  return path.join(SNAPSHOTS, `${hash.digest("hex").slice(0, 32)}.tar`);
}

function claimBuild(lock: string) {
  try {
    closeSync(openSync(lock, "wx"));
    return true;
  } catch {
    return false;
  }
}

async function waitForBuild(snapshot: string, lock: string) {
  while (!existsSync(snapshot)) {
    const started = statSync(lock, { throwIfNoEntry: false })?.mtimeMs;
    if (started === undefined || Date.now() - started > BUILD_WAIT_MS) return;
    await sleep(50);
  }
}

async function migrate(migrations: ReturnType<typeof readMigrations>) {
  const database = new PGlite();
  for (const { sql } of migrations) await database.exec(sql);
  return database;
}

export async function migratedPGlite() {
  const migrations = readMigrations();
  const snapshot = snapshotPath(migrations);
  const lock = `${snapshot}.lock`;
  if (!existsSync(snapshot)) {
    mkdirSync(SNAPSHOTS, { recursive: true });
    const building = claimBuild(lock);
    if (!building) await waitForBuild(snapshot, lock);
    if (!existsSync(snapshot)) {
      try {
        const database = await migrate(migrations);
        const partial = `${snapshot}.${randomUUID()}`;
        writeFileSync(partial, Buffer.from(await (await database.dumpDataDir("none")).arrayBuffer()));
        renameSync(partial, snapshot);
        for (const name of readdirSync(SNAPSHOTS))
          if (name.endsWith(".tar") && name !== path.basename(snapshot)) rmSync(path.join(SNAPSHOTS, name), { force: true });
        await database.close();
      } finally {
        rmSync(lock, { force: true });
      }
    }
  }
  const database = new PGlite({ loadDataDir: new Blob([readFileSync(snapshot)]) });
  await database.waitReady;
  return database;
}

export function routeTransportToPGlite(transport: { sql: Mock; sqlTransaction: Mock }, database: PGlite) {
  transport.sql.mockImplementation(async (query: string, params: unknown[] = []) => (await database.query(query, params)).rows);
  transport.sqlTransaction.mockImplementation((operation: (tx: { query: typeof database.query }) => Promise<unknown>) =>
    database.transaction((tx) => operation({ query: tx.query.bind(tx) as typeof database.query })));
}

export function pglitePool(database: PGlite) {
  const connection = {
    query: async (sql: string, params?: unknown[]) => {
      if (!params?.length && sql.includes(";")) {
        const results = await database.exec(sql);
        const result = results[results.length - 1];
        return { rows: result?.rows ?? [], rowCount: result?.affectedRows ?? 0 };
      }
      const result = await database.query(sql, params);
      return { rows: result.rows, rowCount: result.affectedRows ?? 0 };
    },
    release() {},
  };
  return { on() {}, connect: async () => connection } as unknown as Pool;
}
