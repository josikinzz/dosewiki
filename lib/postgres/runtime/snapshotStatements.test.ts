import { afterEach, describe, expect, it, vi } from "vitest";
import { SnapshotStatementRunner, batchShape, type SnapshotConnection } from "./snapshotStatements";

type Sent = { connection: number; text: string; values: unknown[] };

function connections(count: number, sent: Sent[], rows: (text: string) => Record<string, unknown>[] = () => [{ id: 1 }]) {
  return Array.from({ length: count }, (_, connection): SnapshotConnection => ({
    query: async (text, values = []) => {
      sent.push({ connection, text, values });
      const result = rows(text);
      return { rows: result, rowCount: result.length };
    },
  }));
}

describe("SnapshotStatementRunner", () => {
  it("answers a repeated read from the snapshot with a copy the caller may mutate", async () => {
    const sent: Sent[] = [];
    const runner = new SnapshotStatementRunner(connections(1, sent, () => [{ at: new Date(0), tags: ["a"] }]));
    const read = () => runner.query('SELECT "at", "tags" FROM "t" WHERE "id" = $1', [1], "/* tag */");
    const first = await read();
    const second = await read();
    second.rows[0].tags = ["mutated"];
    (second.rows[0].at as Date).setTime(5);
    const third = await read();
    expect(third.rows).toEqual([{ at: new Date(0), tags: ["a"] }]);
    expect(first.rows).toEqual([{ at: new Date(0), tags: ["a"] }]);
    expect(sent.map((statement) => statement.text)).toEqual([
      'SELECT "at", "tags" FROM "t" WHERE "id" = $1 /* tag */',
      'SELECT "at", "tags" FROM "t" WHERE "id" = $1 /* tag */',
    ]);
    expect(runner.stats).toEqual({ statements: 2, memoHits: 1, batchedReads: 0, prefetchedReads: 0, connections: 1 });
  });

  it("never memoizes a statement that could write or lock", async () => {
    const sent: Sent[] = [];
    const runner = new SnapshotStatementRunner(connections(1, sent));
    for (const text of [
      'SELECT "_id" FROM "t" WHERE "_id" = $1 FOR UPDATE',
      "SELECT pg_advisory_xact_lock(1)",
      "SELECT nextval('s')",
      'UPDATE "t" SET "a" = 1',
    ]) {
      for (let count = 0; count < 3; count += 1) await runner.query(text);
    }
    expect(sent).toHaveLength(12);
    expect(runner.stats.memoHits).toBe(0);
  });

  it("keys the memo on parameters", async () => {
    const sent: Sent[] = [];
    const runner = new SnapshotStatementRunner(connections(1, sent));
    for (const value of [1, 2, 1, 2, 1, 2]) await runner.query('SELECT 1 FROM "t" WHERE "id" = $1', [value]);
    expect(sent.map((statement) => statement.values[0])).toEqual([1, 2, 1, 2]);
  });

  it("spreads concurrent statements over every connection and queues the rest", async () => {
    const sent: Sent[] = [];
    let release: () => void = () => {};
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const held = connections(3, sent).map((connection): SnapshotConnection => ({
      query: async (text, values) => {
        await gate;
        return connection.query(text, values);
      },
    }));
    const runner = new SnapshotStatementRunner(held);
    const reads = Array.from({ length: 7 }, (_, index) => runner.query(`SELECT ${index}`));
    release();
    await Promise.all(reads);
    expect(new Set(sent.map((statement) => statement.connection))).toEqual(new Set([0, 1, 2]));
    expect(sent).toHaveLength(7);
  });

  it("merges waiting reads of one statement into one LATERAL read and splits it back per parameter tuple", async () => {
    const sent: Sent[] = [];
    const lookup = 'SELECT "_id", ("tags")::text AS "tags" FROM "t" WHERE "slug" COLLATE "C" = $1::text ' +
      'AND "n" > $2::float8 AND "k" = ANY($3::text[]) ORDER BY "tags" ASC, "_id" COLLATE "C" ASC LIMIT $4';
    const runner = new SnapshotStatementRunner(connections(1, sent, (text) => text.includes("LATERAL") ? [
      { __snapshot_batch_key: "1", _id: "a1", tags: "[]", __snapshot_batch_rank: "1" },
      { __snapshot_batch_key: "1", _id: "a2", tags: "[1]", __snapshot_batch_rank: "2" },
      { __snapshot_batch_key: "3", _id: "c1", tags: "[]", __snapshot_batch_rank: "1" },
    ] : []));
    const [a, b, c, again] = await Promise.all([
      runner.query(lookup, ["a", 1.5, ["x", "y"], 2], "/* tag */"),
      runner.query(lookup, ["b", 1.5, ["x"], 2], "/* tag */"),
      runner.query(lookup, ["c", 0, [], 5], "/* tag */"),
      runner.query(lookup, ["a", 1.5, ["x", "y"], 2], "/* tag */"),
    ]);
    expect(a.rows).toEqual([{ _id: "a1", tags: "[]" }, { _id: "a2", tags: "[1]" }]);
    expect(again.rows).toEqual(a.rows);
    expect(b.rows).toEqual([]);
    expect(c).toEqual({ rows: [{ _id: "c1", tags: "[]" }], rowCount: 1 });
    const batch = sent.find((statement) => statement.text.includes("LATERAL"));
    expect(JSON.parse(batch?.values[0] as string)).toEqual([["a", 1.5, ["x", "y"], 2], ["b", 1.5, ["x"], 2], ["c", 0, [], 5]]);
    const tuple = '"snapshot_keys"."params"';
    expect(batch?.text).toContain(
      `(SELECT "_id", ("tags")::text AS "tags" FROM "t" WHERE "slug" COLLATE "C" = (${tuple}->>0)::text ` +
      `AND "n" > (${tuple}->>1)::float8 AND "k" = ANY(ARRAY(SELECT "snapshot_element"."value" FROM jsonb_array_elements_text(${tuple}->2) ` +
      `WITH ORDINALITY AS "snapshot_element"("value", "position") ORDER BY "snapshot_element"."position")::text[]) ` +
      `ORDER BY "tags" ASC, "_id" COLLATE "C" ASC LIMIT (${tuple}->>3)::bigint)`,
    );
    expect(batch?.text.endsWith("/* tag */")).toBe(true);
    expect(sent.map((statement) => statement.text.split(" ")[0])).toEqual(["SAVEPOINT", "SELECT", "RELEASE"]);
    expect(runner.stats.batchedReads).toBe(4);
  });

  it("guards only the first batch of a statement with a savepoint", async () => {
    const sent: Sent[] = [];
    const runner = new SnapshotStatementRunner(connections(1, sent, () => []));
    const lookup = 'SELECT "_id" FROM "t" WHERE "k" = $1::text';
    await Promise.all(["a", "b"].map((key) => runner.query(lookup, [key])));
    await Promise.all(["c", "d"].map((key) => runner.query(lookup, [key])));
    expect(sent.map((statement) => statement.text.split(" ")[0])).toEqual(["SAVEPOINT", "SELECT", "RELEASE", "SELECT"]);
  });

  it("runs a batch's reads one by one when Postgres rejects the batch", async () => {
    const sent: Sent[] = [];
    const runner = new SnapshotStatementRunner([{
      query: async (text, values = []) => {
        sent.push({ connection: 0, text, values });
        if (text.includes("LATERAL")) throw new Error("rejected");
        return { rows: [{ _id: String(values[0]) }], rowCount: 1 };
      },
    }]);
    const lookup = 'SELECT "_id" FROM "t" WHERE "slug" COLLATE "C" = $1::text ORDER BY "slug" COLLATE "C" ASC, "_id" COLLATE "C" ASC';
    const results = await Promise.all(["x", "y"].map((slug) => runner.query(lookup, [slug])));
    expect(results.map((result) => result.rows)).toEqual([[{ _id: "x" }], [{ _id: "y" }]]);
    expect(sent.map((statement) => statement.text.split(" ").slice(0, 2).join(" "))).toEqual([
      "SAVEPOINT snapshot_batch_1", 'SELECT "snapshot_keys"."position"', "ROLLBACK TO", 'SELECT "_id"', 'SELECT "_id"',
    ]);
  });

  it("merges id reads and returns each caller only its own ids", async () => {
    const sent: Sent[] = [];
    const runner = new SnapshotStatementRunner(connections(1, sent, () => [{ _id: "i1", n: 1 }, { _id: "i3", n: 3 }]));
    const read = 'SELECT "_id", "n" FROM "rows" WHERE "_id" = ANY($1::text[])';
    const [first, second] = await Promise.all([runner.query(read, [["i1", "i2"]]), runner.query(read, [["i3", "i1"]])]);
    expect(first.rows).toEqual([{ _id: "i1", n: 1 }]);
    expect(second.rows).toEqual([{ _id: "i3", n: 3 }, { _id: "i1", n: 1 }]);
    expect(sent[1].values).toEqual([["i1", "i2", "i3"]]);
  });

  it("batches only reads whose every parameter has a cast it can read back exactly", () => {
    expect(batchShape('SELECT 1 FROM "t" WHERE "k" = $1::text OR "j" @> jsonb_build_array($1::text) LIMIT $2', ["v", 3])).not.toBeNull();
    expect(batchShape('SELECT 1 FROM "t" WHERE "k" = $1', ["v"])).toBeNull();
    expect(batchShape('SELECT 1 FROM "t" WHERE "k" = $1::text OR "n" = $1', ["v"])).toBeNull();
    expect(batchShape('SELECT 1 FROM "t" WHERE "k" = $1::text', [1])).toBeNull();
    expect(batchShape('SELECT 1 FROM "t" WHERE "n" = $1::float8', [-0])).toBeNull();
    expect(batchShape('SELECT 1 FROM "t" WHERE "n" = $1::float8', [Number.NaN])).toBeNull();
    expect(batchShape('SELECT 1 FROM "t" WHERE "u" = $1::uuid', ["v"])).toBeNull();
    expect(batchShape('SELECT 1 FROM "t" WHERE "k" = $1::text FOR UPDATE', ["v"])).toBeNull();
    expect(batchShape('SELECT 1 FROM "t" WHERE "k" = $1::text LIMIT $2', ["v", 1.5])).toBeNull();
  });

  it("reads every later keyset page once one page shows the chain", async () => {
    const sent: Sent[] = [];
    const page = 'SELECT "_id" FROM "docs" WHERE (("_creationTime", "_id" COLLATE "C") > ($1::float8, $2::text) OR ("_creationTime" IS NULL)) ' +
      'ORDER BY "_creationTime" ASC, "_id" COLLATE "C" ASC LIMIT 3 OFFSET 0';
    const keys = Array.from({ length: 9 }, (_, index) => ({ _creationTime: index, _id: `d${index}` }));
    const runner = new SnapshotStatementRunner([{
      query: async (text, values = []) => {
        sent.push({ connection: 0, text, values });
        if (text.startsWith('SELECT "_creationTime", "_id" FROM "docs"')) return { rows: keys, rowCount: keys.length };
        const tuples: Array<[number, string]> = text.includes("LATERAL") ? JSON.parse(values[0] as string) : [values as [number, string]];
        const rows = tuples.map(([after], index) => ({ __snapshot_batch_key: String(index + 1), _id: `after-${after}` }));
        return { rows: text.includes("LATERAL") ? rows : rows.map(({ _id }) => ({ _id })), rowCount: rows.length };
      },
    }]);
    expect((await runner.query(page, [1, "d1"])).rows).toEqual([{ _id: "after-1" }]);
    await new Promise((resolve) => setTimeout(resolve, 40));
    const statementsBefore = sent.length;
    expect((await runner.query(page, [3, "d3"])).rows).toEqual([{ _id: "after-3" }]);
    expect((await runner.query(page, [5, "d5"])).rows).toEqual([{ _id: "after-5" }]);
    expect((await runner.query(page, [7, "d7"])).rows).toEqual([{ _id: "after-7" }]);
    expect(sent.length).toBe(statementsBefore);
    expect(runner.stats.prefetchedReads).toBe(3);
    expect(runner.stats.memoHits).toBe(3);
  });

  it("pings only connections idle past the keepalive window", async () => {
    const sent: Sent[] = [];
    let now = 0;
    const runner = new SnapshotStatementRunner(connections(2, sent), () => now);
    now = 5;
    await runner.query("SELECT 'busy'");
    now = 12;
    await runner.keepAlive(10);
    expect(sent).toEqual([
      { connection: 0, text: "SELECT 'busy'", values: [] },
      { connection: 1, text: "SELECT 1", values: [] },
    ]);
  });
});

describe("PostgresClient.readSnapshot", () => {
  afterEach(() => {
    vi.doUnmock("pg");
    vi.resetModules();
  });

  it("shares one exported read-only snapshot and drops a connection that cannot import it", async () => {
    const log: string[] = [];
    let opened = 0;
    vi.doMock("pg", () => {
      class Pool {
        options = { connectionString: "postgres://db.example/dosewiki" };
        on() {}
        async connect() {
          const id = opened++;
          return {
            query: async (text: string) => {
              log.push(`${id}: ${text}`);
              if (text === "SELECT pg_export_snapshot() AS snapshot") return { rows: [{ snapshot: "00000003-0000001B-1" }] };
              if (id === 2 && text.startsWith("SET TRANSACTION SNAPSHOT")) throw new Error("invalid snapshot identifier");
              return { rows: [{ value: id }], rowCount: 1 };
            },
            release: () => log.push(`${id}: release`),
            on: () => {},
          };
        }
        async end() {
          log.push("pool end");
        }
      }
      return { Pool, default: { Pool } };
    });
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const { PostgresClient } = await import("./client");
    const values = await PostgresClient.readSnapshot("postgres://db.example/dosewiki", async (session) => {
      const rows = await Promise.all([1, 2, 3, 4].map((n) => session.sql(`SELECT ${n} AS "value"`)));
      return rows.flat().map((row) => row.value);
    }, { connections: 3 });

    expect(values.every((value) => value === 0 || value === 1)).toBe(true);
    const of = (id: number) => log.filter((line) => line.startsWith(`${id}: `)).map((line) => line.slice(line.indexOf(" ") + 1));
    expect(of(0).slice(0, 3)).toEqual([
      "BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY",
      expect.stringContaining("set_config('statement_timeout'"),
      "SELECT pg_export_snapshot() AS snapshot",
    ]);
    expect(of(1).slice(0, 3)).toEqual([
      "BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY",
      "SET TRANSACTION SNAPSHOT '00000003-0000001B-1'",
      expect.stringContaining("set_config('statement_timeout'"),
    ]);
    expect(of(2)).toEqual([
      "BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY",
      "SET TRANSACTION SNAPSHOT '00000003-0000001B-1'",
      "release",
    ]);
    const beforeRelease = (lines: string[]) => lines[lines.length - 2];
    expect(beforeRelease(of(0))).toBe("COMMIT");
    expect(beforeRelease(of(1))).toBe("COMMIT");
    expect(log.some((line) => /\b(?:INSERT|UPDATE|DELETE)\b/.test(line))).toBe(false);
  });
});
