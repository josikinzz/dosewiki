import { getFunctionName, type ArgsAndOptions, type FunctionReference, type FunctionReturnType, type OptionalRestArgs, type HttpMutationOptions, type FunctionKind } from "./api";
import type { RegisteredFunction, QueryCtx, MutationCtx } from "./server";
import { Pool, type PoolClient } from "pg";
import { attachDatabasePool } from "@vercel/functions";
import { assertDeploymentEnv } from "./deploymentEnv";
import { assertLiveDatabaseAllowed } from "./buildSnapshotMode";
import { loadIdTableMap, taggedIdTable, PostgresDatabaseReader, PostgresDatabaseWriter, serialExecutor, type Doc, type IdTableMap, type SqlExecutor } from "./db";
import { ArgumentValidationError, validateValue, validateReturn, type IdValidation } from "./validate";
import { RUNTIME_POOL_OPTIONS, beginWithTimeouts, setTransactionTimeouts } from "../transactionTimeouts";
import { SnapshotStatementRunner, type SnapshotStatementStats } from "./snapshotStatements";
import { withTransaction, type SqlClient } from "../documentStore";
import { parsePostgresTarget } from "./target";
import { postgresApplicationName, queryTag } from "./querySource";
import { classifyPostgresError, isConnectionLoss } from "../postgresErrors";
import { assertDataWritesNotFrozen, isDataWriteFreezeActive } from "../../runtime/dataWriteFreeze";
import { notifyCommittedMutation } from "./mutationEvents";

type Registered = RegisteredFunction;

let registry: Record<string, Record<string, unknown>> | null = null;
let registryLoad: Promise<Record<string, Record<string, unknown>>> | null = null;

async function loadRegistry(): Promise<Record<string, Record<string, unknown>>> {
  if (registry) return registry;
  if (!registryLoad) {
    registryLoad = import("./functions.generated").then((module) => {
      registry = module.functionModules;
      return registry;
    });
  }
  return registryLoad;
}

export async function resolveFunction(
  reference: FunctionReference<FunctionKind> | string,
): Promise<{ name: string; fn: Registered }> {
  const name = typeof reference === "string" ? reference : getFunctionName(reference);
  const [modulePath, exportName] = name.split(":");
  const modules = await loadRegistry();
  const module = modules[modulePath ?? ""];
  const fn = module && Object.prototype.hasOwnProperty.call(module, exportName ?? "") ? module[exportName ?? ""] as Registered | undefined : undefined;
  if (name.split(":").length !== 2 || !fn || (fn.kind !== "query" && fn.kind !== "mutation") || typeof fn._handler !== "function" || !fn.args || !fn.returns) throw new Error(`Postgres function ${name} is not registered`);
  return { name, fn };
}

const DEFAULT_MAX_CONNECTIONS = 2;
const MAX_TRANSIENT_ATTEMPTS = 3;

function resolveMaxConnections(value: string | undefined): number {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed >= 1 && parsed <= 4 ? parsed : DEFAULT_MAX_CONNECTIONS;
}

const RUNTIME_MAX_CONNECTIONS = resolveMaxConnections(process.env.POSTGRES_RUNTIME_POOL_MAX);

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function retryTransient<T>(attempt: (attempt: number) => Promise<T>, retryConnectionLoss = false): Promise<T> {
  for (let count = 1; ; count += 1) {
    try {
      return await attempt(count);
    } catch (error) {
      const retryable = classifyPostgresError(error) === "transient" || (retryConnectionLoss && isConnectionLoss(error));
      if (!retryable || count >= MAX_TRANSIENT_ATTEMPTS) throw error;
      if (retryConnectionLoss && isConnectionLoss(error)) console.warn(`postgres: connection lost, rerunning read-only query (attempt ${count + 1}): ${(error as Error).message}`);
      await sleep(25 + Math.random() * 100 * 2 ** count);
    }
  }
}

const TRACE = process.env.POSTGRES_RUNTIME_TRACE === "1";
function trace(kind: string, name: string, executor: SqlExecutor, startedAt: number, attempt = 1): void {
  if (!TRACE) return;
  console.info(`[postgres-runtime] ${kind} ${name} statements=${executor.statements} ms=${Math.round(performance.now() - startedAt)}${attempt > 1 ? ` attempt=${attempt}` : ""}`);
}

function storageFor(client: SqlExecutor) {
  return {
    async getUrl(storageId: string): Promise<string | null> {
      const result = await client.query('SELECT "url" FROM "storageObjects" WHERE "storage_id" = $1', [storageId]);
      return (result.rows[0]?.url as string | undefined) ?? null;
    },
  };
}

const auth = {
  async getUserIdentity() {
    return null;
  },
};

function poolTargetIdentity(pool: Pool): string | undefined {
  const options = pool.options;
  if (!options || options.stream || options.Client) return undefined;
  if (options.connectionString) return parsePostgresTarget(options.connectionString).identity;
  if (!options.host || !options.database || /[/@?#]/.test(options.host)) return undefined;
  const host = options.host.includes(":") && !options.host.startsWith("[") ? `[${options.host}]` : options.host;
  return parsePostgresTarget(`postgres://${host}/${encodeURIComponent(options.database)}`).identity;
}

export type PostgresRuntimeClient = Pick<PostgresClient, "query" | "mutation" | "action" | "sql" | "sqlTransaction" | "end">;

export type PostgresReadSnapshotSession = Pick<PostgresClient, "query" | "sql" | "sqlTransaction"> & {
  stats(): SnapshotStatementStats;
};

const MAX_SNAPSHOT_CONNECTIONS = 32;
const SNAPSHOT_BEGIN = "BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY";
const SNAPSHOT_KEEPALIVE_MS = 10_000;
const EXPORTED_SNAPSHOT_ID = /^[0-9A-F]+-[0-9A-F]+(?:-[0-9]+)?$/i;
// The exporting transaction sits idle while the others import its snapshot,
// and Postgres ends a transaction idle for 30 s. A pooler that queues an
// import longer than this gets no say: the capture reads on fewer connections.
const SNAPSHOT_IMPORT_DEADLINE_MS = 8_000;

// A checked-out pg client that the server closes emits "error"; with no
// listener that ends the process before the failed query can reject.
function watchCheckedOut(client: PoolClient): PoolClient {
  client.on("error", (error) => {
    console.warn(`postgres: snapshot connection closed: ${error.message}`);
  });
  return client;
}

// SET TRANSACTION SNAPSHOT must come before the transaction's first query, so
// the timeouts (set through a SELECT) follow it. A connection that cannot
// import the snapshot in time (a pooler that queues it, or routes it to another
// server) is dropped rather than read from.
async function importSnapshot(pool: Pool, snapshot: string): Promise<PoolClient | null> {
  let client: PoolClient | undefined;
  let abandoned = false;
  const discard = (error: Error) => {
    client?.release(error);
    client = undefined;
  };
  const imported = (async () => {
    client = watchCheckedOut(await pool.connect());
    await client.query(SNAPSHOT_BEGIN);
    await client.query(`SET TRANSACTION SNAPSHOT '${snapshot}'`);
    await setTransactionTimeouts(client);
    return client;
  })();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<null>((resolve) => {
    timer = setTimeout(() => resolve(null), SNAPSHOT_IMPORT_DEADLINE_MS);
  });
  try {
    const winner = await Promise.race([imported, deadline]);
    if (winner) return winner;
    abandoned = true;
    imported.then(() => discard(new Error("snapshot import abandoned")), () => discard(new Error("snapshot import failed")));
    return null;
  } catch (error) {
    if (!abandoned) discard(error as Error);
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export class PostgresClient {
  private readonly targetIdentity: string | undefined;

  constructor(private readonly pool: Pool) {
    this.targetIdentity = poolTargetIdentity(pool);
    pool.on("error", (error) => {
      console.error(`postgres: idle client closed: ${error.message}`);
    });
  }

  private candidateIds(value: unknown): string[] {
    const ids = new Set<string>();
    const seen = new Set<object>();
    const visit = (part: unknown): void => {
      if (typeof part === "string") {
        if (/^[a-z0-9]{32}$/.test(part)) ids.add(part);
      } else if (part && typeof part === "object" && !seen.has(part)) {
        seen.add(part);
        if (Array.isArray(part)) part.forEach(visit);
        else Object.values(part).forEach(visit);
      }
    };
    visit(value);
    return [...ids];
  }

  private async resolveArgumentIds(executor: SqlExecutor, args: Record<string, unknown>, idMap: IdTableMap): Promise<void> {
    const ids = this.candidateIds(args).filter((id) => !idMap.has(id));
    if (!ids.length) return;
    const found = await loadIdTableMap(executor, ids);
    for (const [id, table] of found) idMap.set(id, table);
  }

  private validateArgs(name: string, fn: Registered, args: Record<string, unknown>, idMap: IdTableMap): void {
    validateValue(fn.args, args, `${name} args`, { idTable: (id) => idMap.get(id) ?? taggedIdTable(id) });
  }

  static fromUrl(connectionString: string, max = 4): PostgresClient {
    assertLiveDatabaseAllowed();
    max = Math.min(max, RUNTIME_MAX_CONNECTIONS);
    assertDeploymentEnv();
    const pool = new Pool({ connectionString, max, application_name: postgresApplicationName(), ...RUNTIME_POOL_OPTIONS });
    if (process.env.NEXT_RUNTIME) attachDatabasePool(pool);
    return new PostgresClient(pool);
  }

  /**
   * Runs `operation` against one REPEATABLE READ READ ONLY snapshot. With
   * `connections` above 1 the first transaction exports its snapshot and the
   * others import it, so statements run in parallel and every one of them
   * still sees exactly the rows the first transaction sees.
   */
  static async readSnapshot<T>(
    connectionString: string,
    operation: (session: PostgresReadSnapshotSession) => Promise<T>,
    options: { connections?: number } = {},
  ): Promise<T> {
    assertLiveDatabaseAllowed();
    const wanted = Math.max(1, Math.min(MAX_SNAPSHOT_CONNECTIONS, Math.floor(options.connections ?? 1)));
    const pool = new Pool({ connectionString, max: wanted, application_name: postgresApplicationName(), ...RUNTIME_POOL_OPTIONS });
    const reader = new PostgresClient(pool);
    const open: PoolClient[] = [];
    let keepAlive: ReturnType<typeof setInterval> | undefined;
    try {
      const leader = watchCheckedOut(await pool.connect());
      open.push(leader);
      await leader.query(SNAPSHOT_BEGIN);
      await setTransactionTimeouts(leader);
      if (wanted > 1) {
        const [{ snapshot }] = (await leader.query<{ snapshot: string }>("SELECT pg_export_snapshot() AS snapshot")).rows;
        if (!EXPORTED_SNAPSHOT_ID.test(snapshot)) throw new Error("Postgres exported an unexpected snapshot identifier");
        const followers = await Promise.all(
          Array.from({ length: wanted - 1 }, () => importSnapshot(pool, snapshot)),
        );
        for (const follower of followers) if (follower) open.push(follower);
        if (open.length < wanted) {
          console.warn(`postgres: ${wanted - open.length} of ${wanted - 1} snapshot connections could not import the shared snapshot; reading on ${open.length}`);
        }
      }
      const runner = new SnapshotStatementRunner(open);
      keepAlive = setInterval(() => {
        runner.keepAlive(SNAPSHOT_KEEPALIVE_MS).catch(() => {});
      }, SNAPSHOT_KEEPALIVE_MS);
      keepAlive.unref?.();
      try {
        const result = await operation(reader.snapshotSession(runner));
        clearInterval(keepAlive);
        await Promise.all(open.map((client) => client.query("COMMIT")));
        return result;
      } catch (error) {
        clearInterval(keepAlive);
        await Promise.all(open.map((client) => client.query("ROLLBACK").catch(() => {})));
        throw error;
      }
    } finally {
      clearInterval(keepAlive);
      for (const client of open) client.release();
      await pool.end();
    }
  }

  private snapshotSession(runner: SnapshotStatementRunner): PostgresReadSnapshotSession {
    const executor = (tag: string): SqlExecutor => {
      let statements = 0;
      return {
        get statements() {
          return statements;
        },
        query(sql, params) {
          statements += 1;
          return runner.query(sql, params ?? [], tag);
        },
      };
    };
    const query = async (reference: FunctionReference<"query">, args: Record<string, unknown> = {}): Promise<unknown> => {
      const { name, fn } = await resolveFunction(reference);
      if (!fn.isQuery) throw new Error(`${name} is not a query`);
      validateValue(fn.args, args, `${name} args`);
      const sqlExecutor = executor(queryTag(name));
      const idMap = await this.prepareArguments(sqlExecutor, name, fn, args);
      return this.runQueryOn(sqlExecutor, idMap, name, fn, args);
    };
    const sqlClient = executor(queryTag("sql"));
    return {
      query: ((reference: FunctionReference<"query">, ...rest: unknown[]) =>
        query(reference, rest[0] as Record<string, unknown> | undefined)) as PostgresClient["query"],
      sql: (async (text: string, values: unknown[] = []) => (await sqlClient.query(text, values)).rows) as PostgresClient["sql"],
      sqlTransaction: ((operation: (client: SqlClient) => Promise<unknown>) =>
        operation(sqlClient as unknown as SqlClient)) as PostgresClient["sqlTransaction"],
      stats: () => ({ ...runner.stats }),
    };
  }

  async end(): Promise<void> {
    await this.pool.end();
  }

  async sql<Row extends Record<string, unknown>>(text: string, values: unknown[] = []): Promise<Row[]> {
    return retryTransient(async () => {
      const client = await this.pool.connect();
      try {
        await beginWithTimeouts(client, isDataWriteFreezeActive() ? "BEGIN READ ONLY" : "BEGIN");
        try {
          const result = await client.query<Row>(`${text} ${queryTag("sql")}`, values);
          await client.query("COMMIT");
          return result.rows;
        } catch (error) {
          await client.query("ROLLBACK").catch(() => {});
          throw error;
        }
      } finally {
        client.release();
      }
    });
  }

  async sqlTransaction<T>(operation: (client: SqlClient) => Promise<T>): Promise<T> {
    return retryTransient(() => withTransaction(this.pool, operation));
  }

  private async prepareArguments(
    executor: SqlExecutor,
    name: string,
    fn: Registered,
    args: Record<string, unknown>,
    validatedIds?: readonly IdValidation[],
  ): Promise<IdTableMap> {
    const idMap: IdTableMap = new Map();
    if (validatedIds) {
      const unresolved = [...new Set(
        validatedIds
          .map((entry) => entry.id)
          .filter((id) => !idMap.has(id) && !taggedIdTable(id)),
      )];
      if (unresolved.length) {
        const found = await loadIdTableMap(executor, unresolved);
        for (const [id, table] of found) idMap.set(id, table);
      }
      for (const entry of validatedIds) {
        const knownTable = idMap.get(entry.id) ?? taggedIdTable(entry.id);
        if (knownTable !== undefined && knownTable !== entry.table) {
          throw new ArgumentValidationError(`${entry.where}: id belongs to ${knownTable}, expected ${entry.table}`);
        }
      }
      return idMap;
    }
    await this.resolveArgumentIds(executor, args, idMap);
    this.validateArgs(name, fn, args, idMap);
    return idMap;
  }

  async query<Query extends FunctionReference<"query">>(reference: Query, ...rest: OptionalRestArgs<Query>): Promise<FunctionReturnType<Query>> {
    const args = (rest[0] ?? {}) as Record<string, unknown>;
    const { name, fn } = await resolveFunction(reference);
    if (!fn.isQuery) throw new Error(`${name} is not a query`);
    const validatedIds: IdValidation[] = [];
    validateValue(fn.args, args, `${name} args`, { ids: validatedIds });
    return retryTransient(async (attempt) => {
      const client = await this.pool.connect();
      let lost: Error | undefined;
      try {
        await beginWithTimeouts(client, "BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
        try {
          const executor = serialExecutor(client, queryTag(name));
          const startedAt = performance.now();
          const idMap = await this.prepareArguments(executor, name, fn, args, validatedIds);
          const result = await this.runQueryOn(executor, idMap, name, fn, args, new Map());
          await client.query("COMMIT");
          trace("query", name, executor, startedAt, attempt);
          return result as FunctionReturnType<Query>;
        } catch (error) {
          if (isConnectionLoss(error)) lost = error as Error;
          else await client.query("ROLLBACK").catch(() => {});
          throw error;
        }
      } finally {
        client.release(lost);
      }
    }, true);
  }

  async mutation<Mutation extends FunctionReference<"mutation">>(reference: Mutation, ...rest: ArgsAndOptions<Mutation, HttpMutationOptions>): Promise<FunctionReturnType<Mutation>> {
    assertDataWritesNotFrozen(getFunctionName(reference));
    const args = (rest[0] ?? {}) as Record<string, unknown>;
    const { name, fn } = await resolveFunction(reference);
    if (!fn.isMutation) throw new Error(`${name} is not a mutation`);
    const validatedIds: IdValidation[] = [];
    validateValue(fn.args, args, `${name} args`, { ids: validatedIds });
    const result = await retryTransient(async (attempt) => {
      const client = await this.pool.connect();
      try {
        await beginWithTimeouts(client, "BEGIN ISOLATION LEVEL SERIALIZABLE");
        try {
          const executor = serialExecutor(client, queryTag(name));
          const startedAt = performance.now();
          const idMap = await this.prepareArguments(executor, name, fn, args, validatedIds);
          const result = await this.runMutationOn(executor, idMap, name, fn, args, new Map());
          await client.query("COMMIT");
          trace("mutation", name, executor, startedAt, attempt);
          return result as FunctionReturnType<Mutation>;
        } catch (error) {
          await client.query("ROLLBACK").catch(() => {});
          throw error;
        }
      } finally {
        client.release();
      }
    });
    notifyCommittedMutation(name);
    return result;
  }

  async action<Action extends FunctionReference<"action">>(reference: Action, ..._rest: OptionalRestArgs<Action>): Promise<FunctionReturnType<Action>> {
    throw new Error(`${getFunctionName(reference)}: actions cannot run inside the Postgres callable executor`);
  }

  private async runQueryOn(client: SqlExecutor, idMap: IdTableMap, name: string, fn: Registered, args: Record<string, unknown>, docCache: Map<string, Doc | null> = new Map()): Promise<unknown> {
    const ctx = {
      targetIdentity: this.targetIdentity,
      db: new PostgresDatabaseReader(client, idMap, docCache),
      auth,
      storage: storageFor(client),
      runQuery: async (reference: FunctionReference<"query"> | string, nested: Record<string, unknown> = {}) => {
        const target = await resolveFunction(reference);
        if (!target.fn.isQuery) throw new Error(`${target.name} is not a query`);
        await this.resolveArgumentIds(client, nested, idMap);
        this.validateArgs(target.name, target.fn, nested, idMap);
        return this.runQueryOn(client, idMap, target.name, target.fn, nested, docCache);
      },
    };
    const result = await fn._handler(ctx as unknown as QueryCtx, args);
    return validateReturn(fn.returns, result, `${name} return`, { idTable: (id) => idMap.get(id) ?? taggedIdTable(id) });
  }

  private async runMutationOn(client: SqlExecutor, idMap: IdTableMap, name: string, fn: Registered, args: Record<string, unknown>, docCache: Map<string, Doc | null> = new Map()): Promise<unknown> {
    const ctx = {
      targetIdentity: this.targetIdentity,
      db: new PostgresDatabaseWriter(client, idMap, docCache),
      auth,
      storage: storageFor(client),
      runQuery: async (reference: FunctionReference<"query"> | string, nested: Record<string, unknown> = {}) => {
        const target = await resolveFunction(reference);
        if (!target.fn.isQuery) throw new Error(`${target.name} is not a query`);
        await this.resolveArgumentIds(client, nested, idMap);
        this.validateArgs(target.name, target.fn, nested, idMap);
        return this.runQueryOn(client, idMap, target.name, target.fn, nested, docCache);
      },
      runMutation: async (reference: FunctionReference<"mutation"> | string, nested: Record<string, unknown> = {}) => {
        const target = await resolveFunction(reference);
        if (!target.fn.isMutation) throw new Error(`${target.name} is not a mutation`);
        await this.resolveArgumentIds(client, nested, idMap);
        this.validateArgs(target.name, target.fn, nested, idMap);
        return this.runMutationOn(client, idMap, target.name, target.fn, nested, docCache);
      },
    };
    const result = await fn._handler(ctx as unknown as MutationCtx, args);
    return validateReturn(fn.returns, result, `${name} return`, { idTable: (id) => idMap.get(id) ?? taggedIdTable(id) });
  }
}
