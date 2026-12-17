// Statement runner for PostgresClient.readSnapshot. Every connection it holds
// is inside a REPEATABLE READ READ ONLY transaction on the same exported
// snapshot, so any statement returns the same rows on any of them, and a
// statement repeated with the same parameters returns the same rows again.
// That lets the runner answer repeats from memory and merge per-record reads
// that wait for a connection into one read.

export type SnapshotQueryResult = { rows: Record<string, unknown>[]; rowCount: number | null };

export type SnapshotConnection = {
  query(text: string, values?: unknown[]): Promise<SnapshotQueryResult>;
};

const READ_STATEMENT = /^\s*(?:SELECT|WITH)\b/i;
const WRITE_KEYWORD = /\b(?:INSERT|UPDATE|DELETE|MERGE|TRUNCATE|NEXTVAL|SETVAL|PG_ADVISORY\w*|FOR\s+(?:NO\s+KEY\s+)?UPDATE|FOR\s+(?:KEY\s+)?SHARE)\b/i;

/** Copies rows so callers that mutate a result never change a memoized one. */
export function cloneSnapshotValue<T>(value: T): T {
  if (value === null || typeof value !== "object") return value;
  if (value instanceof Date) return new Date(value.getTime()) as T;
  if (Buffer.isBuffer(value)) return Buffer.from(value) as T;
  if (Array.isArray(value)) return value.map(cloneSnapshotValue) as T;
  const copy: Record<string, unknown> = {};
  for (const [key, item] of Object.entries(value as Record<string, unknown>)) copy[key] = cloneSnapshotValue(item);
  return copy as T;
}

function normalize(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

function memoKey(text: string, values: readonly unknown[]): string | null {
  if (!READ_STATEMENT.test(text) || WRITE_KEYWORD.test(text)) return null;
  try {
    return `${normalize(text)}\u0000${JSON.stringify(values)}`;
  } catch {
    return null;
  }
}

// Two kinds of per-record reads are merged while they wait for a connection:
//
// - a read whose every parameter is cast to a type below (or is a LIMIT or
//   OFFSET count) runs once per parameter tuple as a LATERAL subquery over a
//   jsonb array of the tuples. The subquery is the statement verbatim with
//   each `$n` read back from its tuple, so its ORDER BY, LIMIT, DISTINCT ON
//   and GROUP BY mean exactly what they meant. Reads merge only with reads of
//   the same text.
// - `SELECT <list> FROM "t" WHERE "_id" = ANY($1::text[])` (getMany and the
//   id-to-table lookup, both order-free) runs once for the union of the ids.
const ID_LOOKUP = /^SELECT (.+) FROM "(\w+)" WHERE "_id" = ANY\(\$1::text\[\]\)$/s;
const PARAMETER = /(LIMIT |OFFSET )?\$(\d+)(?:::(text\[\]|text|float8|bigint|int8|integer|int4|boolean|jsonb))?(?![\w[])/g;

// A keyset page the query builder's paginate() sends after the first page.
// Its cursor is the last row of the page before, so once one such page is
// seen, the table's ordered keys give every later page's parameters.
const KEYSET_PAGE =
  /^SELECT .+ FROM "(\w+)" WHERE \(\("_creationTime", "_id" COLLATE "C"\) > \(\$1::float8, \$2::text\) OR \("_creationTime" IS NULL\)\) ORDER BY "_creationTime" ASC, "_id" COLLATE "C" ASC LIMIT (\d+) OFFSET 0$/s;

const BATCH_KEY = "__snapshot_batch_key";
const BATCH_RANK = "__snapshot_batch_rank";
const TUPLE = '"snapshot_keys"."params"';
const MAX_TUPLE_BATCH = 200;
const MAX_ID_BATCH = 4_000;
// Reads of one shape issued within this window of each other go out together.
// A round trip to the database costs far more, so waiting is nearly free.
const BATCH_GATHER_MS = 15;

type Pending = { values: unknown[]; text: string; tag: string; resolve: (result: SnapshotQueryResult) => void; reject: (error: unknown) => void };

type BatchShape =
  | { kind: "tuples"; key: string; inner: string }
  | { kind: "ids"; key: string; select: string; table: string };

const isInteger = (value: unknown) =>
  (typeof value === "number" && Number.isSafeInteger(value)) || (typeof value === "string" && /^-?\d+$/.test(value));

// Each cast's parameter must hold a value whose JSON text reads back to the
// same SQL value: -0, NaN and Infinity have no such JSON form.
const CASTS: Readonly<Record<string, { accepts: (value: unknown) => boolean; read: (index: number) => string }>> = {
  text: { accepts: (value) => typeof value === "string", read: (index) => `(${TUPLE}->>${index})::text` },
  "text[]": {
    accepts: (value) => Array.isArray(value) && value.every((item) => typeof item === "string"),
    read: (index) =>
      `ARRAY(SELECT "snapshot_element"."value" FROM jsonb_array_elements_text(${TUPLE}->${index}) ` +
      `WITH ORDINALITY AS "snapshot_element"("value", "position") ORDER BY "snapshot_element"."position")::text[]`,
  },
  float8: {
    accepts: (value) => (typeof value === "number" && Number.isFinite(value) && !Object.is(value, -0)) || value === "-0",
    read: (index) => `(${TUPLE}->>${index})::float8`,
  },
  bigint: { accepts: isInteger, read: (index) => `(${TUPLE}->>${index})::bigint` },
  int8: { accepts: isInteger, read: (index) => `(${TUPLE}->>${index})::int8` },
  integer: { accepts: isInteger, read: (index) => `(${TUPLE}->>${index})::integer` },
  int4: { accepts: isInteger, read: (index) => `(${TUPLE}->>${index})::int4` },
  boolean: { accepts: (value) => typeof value === "boolean", read: (index) => `(${TUPLE}->>${index})::boolean` },
  jsonb: { accepts: (value) => typeof value === "string", read: (index) => `(${TUPLE}->>${index})::jsonb` },
};

function tupleStatement(sql: string, values: readonly unknown[]): string | null {
  let usable = true;
  const inner = sql.replace(PARAMETER, (_match, clause: string | undefined, digits: string, cast: string | undefined) => {
    const index = Number(digits) - 1;
    const value = values[index];
    const kind = cast ?? (clause ? "bigint" : undefined);
    const rule = kind === undefined ? undefined : CASTS[kind];
    if (!rule || index < 0 || index >= values.length || !rule.accepts(value)) {
      usable = false;
      return _match;
    }
    return `${clause ?? ""}${rule.read(index)}`;
  });
  return usable ? inner : null;
}

export function batchShape(text: string, values: readonly unknown[]): BatchShape | null {
  if (values.length === 0 || !READ_STATEMENT.test(text) || WRITE_KEYWORD.test(text)) return null;
  const sql = normalize(text);
  if (sql.includes(";") || sql.includes("snapshot_")) return null;
  const ids = ID_LOOKUP.exec(sql);
  if (ids && values.length === 1 && Array.isArray(values[0]) && values[0].every((id) => typeof id === "string")) {
    const [, select, table] = ids;
    return { kind: "ids", key: `ids\u0000${sql}`, select, table };
  }
  const inner = tupleStatement(sql, values);
  return inner === null ? null : { kind: "tuples", key: `tuples\u0000${sql}`, inner };
}

function withoutBatchColumns(row: Record<string, unknown>): Record<string, unknown> {
  const copy: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(row)) if (key !== BATCH_KEY && key !== BATCH_RANK) copy[key] = value;
  return copy;
}

export type SnapshotStatementStats = {
  statements: number;
  memoHits: number;
  batchedReads: number;
  prefetchedReads: number;
  connections: number;
};

/**
 * Hands each statement to the connection idle longest, so every connection
 * keeps running statements and none reaches idle_in_transaction_session_timeout
 * while another works. A statement already answered once in this snapshot is
 * answered again from memory; only repeats are kept, so one-off bulk pages are
 * not held twice.
 */
export class SnapshotStatementRunner {
  private readonly idle: SnapshotConnection[];
  private readonly waiting: Array<(connection: SnapshotConnection) => void> = [];
  private readonly seen = new Set<string>();
  private readonly memo = new Map<string, Promise<SnapshotQueryResult>>();
  private readonly lastUsed = new Map<SnapshotConnection, number>();
  private readonly batches = new Map<string, { shape: BatchShape; pending: Pending[] }>();
  private savepoints = 0;
  private readonly verifiedShapes = new Set<string>();
  private readonly tableKeys = new Map<string, Promise<Array<readonly [unknown, unknown]>>>();
  private readonly prefetchedChains = new Set<string>();
  readonly stats: SnapshotStatementStats;

  constructor(connections: readonly SnapshotConnection[], private readonly now: () => number = () => performance.now()) {
    if (connections.length === 0) throw new Error("A snapshot statement runner needs at least one connection");
    this.idle = [...connections];
    for (const connection of connections) this.lastUsed.set(connection, this.now());
    this.stats = { statements: 0, memoHits: 0, batchedReads: 0, prefetchedReads: 0, connections: connections.length };
  }

  private acquire(): Promise<SnapshotConnection> {
    const connection = this.idle.shift();
    if (connection) return Promise.resolve(connection);
    return new Promise((resolve) => this.waiting.push(resolve));
  }

  private release(connection: SnapshotConnection): void {
    this.lastUsed.set(connection, this.now());
    const next = this.waiting.shift();
    if (next) next(connection);
    else this.idle.push(connection);
  }

  /** Runs a statement on a connection no statement has used for `idleMs`. */
  async keepAlive(idleMs: number, statement = "SELECT 1"): Promise<void> {
    const cutoff = this.now() - idleMs;
    const stale = this.idle.filter((connection) => (this.lastUsed.get(connection) ?? 0) <= cutoff);
    for (const connection of stale) {
      const index = this.idle.indexOf(connection);
      if (index === -1) continue;
      this.idle.splice(index, 1);
      try {
        await connection.query(statement);
      } finally {
        this.release(connection);
      }
    }
  }

  private async send(connection: SnapshotConnection, text: string, values: unknown[]): Promise<SnapshotQueryResult> {
    this.stats.statements += 1;
    const result = await connection.query(text, values);
    return { rows: result.rows, rowCount: result.rowCount };
  }

  private async execute(text: string, values: unknown[]): Promise<SnapshotQueryResult> {
    const connection = await this.acquire();
    try {
      return await this.send(connection, text, values);
    } finally {
      this.release(connection);
    }
  }

  private enqueue(shape: BatchShape, text: string, values: unknown[], tag: string): Promise<SnapshotQueryResult> {
    return new Promise((resolve, reject) => {
      let batch = this.batches.get(shape.key);
      if (!batch) {
        batch = { shape, pending: [] };
        this.batches.set(shape.key, batch);
        setTimeout(() => void this.flush(shape.key), BATCH_GATHER_MS);
      }
      batch.pending.push({ text, values, tag, resolve, reject });
    });
  }

  // Statements of one shape gather for BATCH_GATHER_MS and then for as long
  // as the flush waits for a connection; whatever has gathered goes out as
  // one read.
  private async flush(key: string): Promise<void> {
    const connection = await this.acquire();
    const batch = this.batches.get(key);
    if (!batch) {
      this.release(connection);
      return;
    }
    const limit = batch.shape.kind === "tuples" ? MAX_TUPLE_BATCH : MAX_ID_BATCH;
    const taken = batch.pending.splice(0, limit);
    if (batch.pending.length === 0) this.batches.delete(key);
    else setImmediate(() => void this.flush(key));
    try {
      if (taken.length === 1) {
        taken[0].resolve(await this.send(connection, taken[0].text, taken[0].values));
      } else {
        await this.runBatch(connection, batch.shape, taken);
      }
    } catch (error) {
      for (const entry of taken) entry.reject(error);
    } finally {
      this.release(connection);
    }
  }

  private async runBatch(connection: SnapshotConnection, shape: BatchShape, taken: Pending[]): Promise<void> {
    const read = () =>
      shape.kind === "tuples" ? this.tupleBatch(connection, shape, taken) : this.idBatch(connection, shape, taken);
    let rows: Record<string, unknown>[];
    if (this.verifiedShapes.has(shape.key)) {
      // This shape already ran as a batch, so Postgres accepts the rewrite; an
      // error now comes from the data and would have failed the reads alone.
      rows = await read();
    } else {
      // A savepoint keeps a rewrite Postgres rejects from aborting the shared
      // transaction; its reads then run one by one as sent.
      const savepoint = `snapshot_batch_${++this.savepoints}`;
      await this.send(connection, `SAVEPOINT ${savepoint}`, []);
      try {
        rows = await read();
        await this.send(connection, `RELEASE SAVEPOINT ${savepoint}`, []);
        this.verifiedShapes.add(shape.key);
      } catch {
        await this.send(connection, `ROLLBACK TO SAVEPOINT ${savepoint}`, []);
        for (const entry of taken) {
          try {
            entry.resolve(await this.send(connection, entry.text, entry.values));
          } catch (error) {
            entry.reject(error);
          }
        }
        return;
      }
    }
    this.stats.batchedReads += taken.length;
    if (shape.kind === "tuples") {
      const tuples = this.distinctTuples(taken);
      const byPosition = new Map<string, Record<string, unknown>[]>();
      for (const row of rows) {
        const position = String(row[BATCH_KEY]);
        let list = byPosition.get(position);
        if (!list) byPosition.set(position, (list = []));
        list.push(withoutBatchColumns(row));
      }
      for (const entry of taken) {
        const position = String(tuples.positions.get(JSON.stringify(entry.values)));
        const own = (byPosition.get(position) ?? []).map(cloneSnapshotValue);
        entry.resolve({ rows: own, rowCount: own.length });
      }
    } else {
      const byId = new Map(rows.map((row) => [row._id as string, row]));
      for (const entry of taken) {
        const own = [...new Set(entry.values[0] as string[])].flatMap((id) => {
          const row = byId.get(id);
          return row ? [cloneSnapshotValue(row)] : [];
        });
        entry.resolve({ rows: own, rowCount: own.length });
      }
    }
  }

  private distinctTuples(taken: Pending[]): { tuples: unknown[][]; positions: Map<string, number> } {
    const positions = new Map<string, number>();
    const tuples: unknown[][] = [];
    for (const entry of taken) {
      const key = JSON.stringify(entry.values);
      if (!positions.has(key)) {
        tuples.push(entry.values);
        positions.set(key, tuples.length);
      }
    }
    return { tuples, positions };
  }

  private async tupleBatch(
    connection: SnapshotConnection,
    shape: Extract<BatchShape, { kind: "tuples" }>,
    taken: Pending[],
  ): Promise<Record<string, unknown>[]> {
    // row_number() OVER () numbers the subquery's rows in the order its own
    // ORDER BY produced them; the outer ORDER BY keeps that order per tuple.
    const sql =
      `SELECT "snapshot_keys"."position" AS "${BATCH_KEY}", "snapshot_rows".* ` +
      `FROM jsonb_array_elements($1::jsonb) WITH ORDINALITY AS "snapshot_keys"("params", "position") ` +
      `CROSS JOIN LATERAL (SELECT "snapshot_inner".*, row_number() OVER () AS "${BATCH_RANK}" FROM (${shape.inner}) AS "snapshot_inner") AS "snapshot_rows" ` +
      `ORDER BY "snapshot_keys"."position", "snapshot_rows"."${BATCH_RANK}"` +
      (taken[0].tag ? ` ${taken[0].tag}` : "");
    return (await this.send(connection, sql, [JSON.stringify(this.distinctTuples(taken).tuples)])).rows;
  }

  private async idBatch(
    connection: SnapshotConnection,
    shape: Extract<BatchShape, { kind: "ids" }>,
    taken: Pending[],
  ): Promise<Record<string, unknown>[]> {
    const ids = [...new Set(taken.flatMap((entry) => entry.values[0] as string[]))];
    const sql = `SELECT ${shape.select} FROM "${shape.table}" WHERE "_id" = ANY($1::text[])${taken[0].tag ? ` ${taken[0].tag}` : ""}`;
    const rows = (await this.send(connection, sql, [ids])).rows;
    if (rows.some((row) => typeof row._id !== "string")) throw new Error("Batched id read returned rows without _id");
    return rows;
  }

  private dispatch(text: string, values: unknown[], tag: string): Promise<SnapshotQueryResult> {
    const shape = batchShape(text, values);
    if (shape) return this.enqueue(shape, tag ? `${text} ${tag}` : text, values, tag);
    return this.execute(tag ? `${text} ${tag}` : text, values);
  }

  // Reads every later page of a keyset chain at once, as one batched read,
  // and keeps each answer for the page statement it would be. A guess that
  // never comes (a caller that stops early) costs a read, never a wrong row:
  // only the identical statement with identical parameters takes an answer.
  private prefetchKeysetPages(text: string, values: unknown[], tag: string): void {
    const sql = normalize(text);
    const page = KEYSET_PAGE.exec(sql);
    if (!page || values.length !== 2 || typeof values[0] !== "number" || typeof values[1] !== "string") return;
    const shape = batchShape(text, values);
    const stride = Number(page[2]) - 1;
    if (!shape || stride < 1 || this.prefetchedChains.has(sql)) return;
    this.prefetchedChains.add(sql);
    const table = page[1];
    let keys = this.tableKeys.get(table);
    if (!keys) {
      keys = this.execute(`SELECT "_creationTime", "_id" FROM "${table}" ORDER BY "_creationTime" ASC, "_id" COLLATE "C" ASC`, [])
        .then((result) => result.rows.map((row) => [row._creationTime, row._id] as const));
      this.tableKeys.set(table, keys);
    }
    void keys.then((ordered) => {
      const start = ordered.findIndex(([creationTime, id]) => creationTime === values[0] && id === values[1]);
      if (start === -1) return;
      for (let index = start + stride; index < ordered.length; index += stride) {
        const params = [...ordered[index]];
        const key = memoKey(text, params);
        if (key === null || this.seen.has(key) || this.memo.has(key) || batchShape(text, params) === null) continue;
        this.seen.add(key);
        const pending = this.enqueue(shape, tag ? `${text} ${tag}` : text, params, tag);
        this.memo.set(key, pending);
        pending.catch(() => this.memo.delete(key));
        this.stats.prefetchedReads += 1;
      }
    }, () => {});
  }

  /** `tag` is appended to the sent text (a query-source comment) but not to the memo key. */
  async query(text: string, values: unknown[] = [], tag = ""): Promise<SnapshotQueryResult> {
    const key = memoKey(text, values);
    if (key === null) return this.execute(tag ? `${text} ${tag}` : text, values);
    const memoized = this.memo.get(key);
    if (memoized) {
      this.stats.memoHits += 1;
      return cloneSnapshotValue(await memoized);
    }
    if (!this.seen.has(key)) {
      this.seen.add(key);
      this.prefetchKeysetPages(text, values, tag);
      return this.dispatch(text, values, tag);
    }
    const pending = this.dispatch(text, values, tag);
    this.memo.set(key, pending);
    pending.catch(() => this.memo.delete(key));
    return cloneSnapshotValue(await pending);
  }
}
