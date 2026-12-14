import { getFunctionName, type ArgsAndOptions, type FunctionReference, type FunctionReturnType, type OptionalRestArgs, type HttpMutationOptions, type FunctionKind } from "./api";
import type { RegisteredFunction, QueryCtx, MutationCtx } from "./server";
import { Pool, type PoolClient } from "pg";
import { attachDatabasePool } from "@vercel/functions";
import { assertDeploymentEnv } from "./deploymentEnv";
import { assertLiveDatabaseAllowed } from "./buildSnapshotMode";
import { loadIdTableMap, taggedIdTable, PostgresDatabaseReader, PostgresDatabaseWriter, serialExecutor, type IdTableMap, type SqlExecutor } from "./db";
import { validateValue, validateReturn } from "./validate";
import { RUNTIME_POOL_OPTIONS, beginWithTimeouts } from "../transactionTimeouts";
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

export type PostgresReadSnapshotSession = Pick<PostgresClient, "query" | "sql" | "sqlTransaction">;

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

  static async readSnapshot<T>(
    connectionString: string,
    operation: (session: PostgresReadSnapshotSession) => Promise<T>,
  ): Promise<T> {
    assertLiveDatabaseAllowed();
    const pool = new Pool({ connectionString, max: 1, application_name: postgresApplicationName(), ...RUNTIME_POOL_OPTIONS });
    const reader = new PostgresClient(pool);
    try {
      const client = await pool.connect();
      try {
        await beginWithTimeouts(client, "BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
        try {
          const result = await operation(reader.snapshotSession(client));
          await client.query("COMMIT");
          return result;
        } catch (error) {
          await client.query("ROLLBACK").catch(() => {});
          throw error;
        }
      } finally {
        client.release();
      }
    } finally {
      await pool.end();
    }
  }

  private snapshotSession(client: PoolClient): PostgresReadSnapshotSession {
    const query = async (reference: FunctionReference<"query">, args: Record<string, unknown> = {}): Promise<unknown> => {
      const { name, fn } = await resolveFunction(reference);
      if (!fn.isQuery) throw new Error(`${name} is not a query`);
      validateValue(fn.args, args, `${name} args`);
      const executor = serialExecutor(client, queryTag(name));
      const idMap = await this.prepareArguments(executor, name, fn, args);
      return this.runQueryOn(executor, idMap, name, fn, args);
    };
    return {
      query: ((reference: FunctionReference<"query">, ...rest: unknown[]) =>
        query(reference, rest[0] as Record<string, unknown> | undefined)) as PostgresClient["query"],
      sql: (async (text: string, values: unknown[] = []) =>
        (await client.query(`${text} ${queryTag("sql")}`, values)).rows) as PostgresClient["sql"],
      sqlTransaction: ((operation: (sqlClient: SqlClient) => Promise<unknown>) => operation(client)) as PostgresClient["sqlTransaction"],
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

  private async prepareArguments(executor: SqlExecutor, name: string, fn: Registered, args: Record<string, unknown>): Promise<IdTableMap> {
    const idMap: IdTableMap = new Map();
    await this.resolveArgumentIds(executor, args, idMap);
    this.validateArgs(name, fn, args, idMap);
    return idMap;
  }

  async query<Query extends FunctionReference<"query">>(reference: Query, ...rest: OptionalRestArgs<Query>): Promise<FunctionReturnType<Query>> {
    const args = (rest[0] ?? {}) as Record<string, unknown>;
    const { name, fn } = await resolveFunction(reference);
    if (!fn.isQuery) throw new Error(`${name} is not a query`);
    validateValue(fn.args, args, `${name} args`);
    return retryTransient(async (attempt) => {
      const client = await this.pool.connect();
      let lost: Error | undefined;
      try {
        await beginWithTimeouts(client, "BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
        try {
          const executor = serialExecutor(client, queryTag(name));
          const startedAt = performance.now();
          const idMap = await this.prepareArguments(executor, name, fn, args);
          const result = await this.runQueryOn(executor, idMap, name, fn, args);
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
    validateValue(fn.args, args, `${name} args`);
    const result = await retryTransient(async (attempt) => {
      const client = await this.pool.connect();
      try {
        await beginWithTimeouts(client, "BEGIN ISOLATION LEVEL SERIALIZABLE");
        try {
          const executor = serialExecutor(client, queryTag(name));
          const startedAt = performance.now();
          const idMap = await this.prepareArguments(executor, name, fn, args);
          const result = await this.runMutationOn(executor, idMap, name, fn, args);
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

  private async runQueryOn(client: SqlExecutor, idMap: IdTableMap, name: string, fn: Registered, args: Record<string, unknown>): Promise<unknown> {
    const ctx = {
      targetIdentity: this.targetIdentity,
      db: new PostgresDatabaseReader(client, idMap),
      auth,
      storage: storageFor(client),
      runQuery: async (reference: FunctionReference<"query"> | string, nested: Record<string, unknown> = {}) => {
        const target = await resolveFunction(reference);
        if (!target.fn.isQuery) throw new Error(`${target.name} is not a query`);
        await this.resolveArgumentIds(client, nested, idMap);
        this.validateArgs(target.name, target.fn, nested, idMap);
        return this.runQueryOn(client, idMap, target.name, target.fn, nested);
      },
    };
    const result = await fn._handler(ctx as unknown as QueryCtx, args);
    return validateReturn(fn.returns, result, `${name} return`, { idTable: (id) => idMap.get(id) ?? taggedIdTable(id) });
  }

  private async runMutationOn(client: SqlExecutor, idMap: IdTableMap, name: string, fn: Registered, args: Record<string, unknown>): Promise<unknown> {
    const ctx = {
      targetIdentity: this.targetIdentity,
      db: new PostgresDatabaseWriter(client, idMap),
      auth,
      storage: storageFor(client),
      runQuery: async (reference: FunctionReference<"query"> | string, nested: Record<string, unknown> = {}) => {
        const target = await resolveFunction(reference);
        if (!target.fn.isQuery) throw new Error(`${target.name} is not a query`);
        await this.resolveArgumentIds(client, nested, idMap);
        this.validateArgs(target.name, target.fn, nested, idMap);
        return this.runQueryOn(client, idMap, target.name, target.fn, nested);
      },
      runMutation: async (reference: FunctionReference<"mutation"> | string, nested: Record<string, unknown> = {}) => {
        const target = await resolveFunction(reference);
        if (!target.fn.isMutation) throw new Error(`${target.name} is not a mutation`);
        await this.resolveArgumentIds(client, nested, idMap);
        this.validateArgs(target.name, target.fn, nested, idMap);
        return this.runMutationOn(client, idMap, target.name, target.fn, nested);
      },
    };
    const result = await fn._handler(ctx as unknown as MutationCtx, args);
    return validateReturn(fn.returns, result, `${name} return`, { idTable: (id) => idMap.get(id) ?? taggedIdTable(id) });
  }
}
