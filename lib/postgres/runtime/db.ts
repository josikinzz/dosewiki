import { encodeDocumentValue, encodeField, losslessSelectList } from "../documentCodec";
import { tableColumns, type ColumnSpec, type TableName } from "../schema.generated";
import { lockLocalizedPublicationIndexes, refreshLocalizedPublicationIndexes } from "../../translation/publicationIndexStore";
import { EditorialProjectionReader } from "./dbEditorialReads";
import { mintDataId, taggedIdTable, type IdTableMap } from "./dbIds";
import { QueryInitializer } from "./dbQuery";
import { assertTable, fromRow, isTableName, quote, toRow, type Doc, type SqlExecutor } from "./dbRows";

export { serialExecutor, type Doc, type SqlExecutor } from "./dbRows";
export { loadIdTableMap, mintDataId, taggedIdTable, type IdTableMap } from "./dbIds";

const CACHED_TABLES = new Set<TableName>([
  "substanceIndex",
  "changelog",
  "replications",
  "tripReports",
  "articleDrafts",
  "publicCachePublications",
]);

export class PostgresDatabaseReader extends EditorialProjectionReader {
  private readonly idTables = new Map<string, TableName | null>();

  constructor(
    client: SqlExecutor,
    private readonly knownIds: IdTableMap,
    protected readonly docCache: Map<string, Doc | null> = new Map(),
  ) {
    super(client);
  }

  protected tableOfSync(id: string): TableName | null | undefined {
    const cached = this.idTables.get(id);
    if (cached !== undefined) return cached;
    const known = this.knownIds.get(id);
    if (known) return known;
    const tagged = taggedIdTable(id);
    if (tagged) return tagged;
    return undefined;
  }

  readonly system = {
    get: async () => null,
    query: () => {
      throw new Error("System tables are not available on the Postgres runtime");
    },
  };

  protected async tableOf(id: string): Promise<TableName | null> {
    const sync = this.tableOfSync(id);
    if (sync !== undefined) return sync;
    const result = await this.client.query('SELECT "table" FROM "documentIds" WHERE "_id" = $1', [id]);
    const table = result.rows[0]?.table as string | undefined;
    const resolved = table && isTableName(table) ? table : null;
    this.idTables.set(id, resolved);
    if (resolved) this.knownIds.set(id, resolved);
    return resolved;
  }

  protected rememberTable(id: string, table: TableName | null): void {
    this.idTables.set(id, table);
    if (table) this.knownIds.set(id, table);
    else this.knownIds.delete(id);
  }

  protected rememberDoc(table: TableName, id: string, doc: Doc | null): void {
    if (!CACHED_TABLES.has(table)) return;
    this.docCache.set(id, doc ? structuredClone(doc) : null);
  }

  async get(idOrTable: string, maybeId?: string): Promise<Doc | null> {
    const id = maybeId ?? idOrTable;
    const table = maybeId ? assertTable(idOrTable) : await this.tableOf(id);
    if (!table) return null;
    if (CACHED_TABLES.has(table) && this.docCache.has(id)) {
      const cached = this.docCache.get(id);
      return cached ? structuredClone(cached) : null;
    }
    const result = await this.client.query(
      `SELECT ${losslessSelectList(table)} FROM ${quote(table)} WHERE "_id" = $1`,
      [id],
    );
    const row = result.rows[0] as Record<string, unknown> | undefined;
    if (row) this.rememberTable(id, table);
    const doc = row ? fromRow(table, row) : null;
    this.rememberDoc(table, id, doc);
    return doc;
  }

  async getMany(table: string, ids: readonly string[]): Promise<Array<Doc | null>> {
    const name = assertTable(table);
    if (!ids.length) return [];
    const result = await this.client.query(
      `SELECT ${losslessSelectList(name)} FROM ${quote(name)} WHERE "_id" = ANY($1::text[])`,
      [[...new Set(ids)]],
    );
    const byId = new Map<string, Doc>();
    for (const row of result.rows as Record<string, unknown>[]) {
      const doc = fromRow(name, row);
      this.rememberTable(doc._id, name);
      this.rememberDoc(name, doc._id, doc);
      byId.set(doc._id, doc);
    }
    return ids.map((id) => byId.get(id) ?? null);
  }

  async getPublicCachePublicationsByKeys(keys: readonly string[]): Promise<Doc[]> {
    const uniqueKeys = [...new Set(keys)];
    if (!uniqueKeys.length) return [];
    const result = await this.client.query(
      `SELECT ${losslessSelectList("publicCachePublications")} FROM "publicCachePublications" WHERE "key" = ANY($1::text[])`,
      [uniqueKeys],
    );
    return (result.rows as Record<string, unknown>[]).map((row) => {
      const doc = fromRow("publicCachePublications", row);
      this.rememberTable(doc._id, "publicCachePublications");
      this.rememberDoc("publicCachePublications", doc._id, doc);
      return doc;
    });
  }

  query(table: string) {
    return new QueryInitializer(this.client, assertTable(table), (id, t, fullDoc) => {
      this.rememberTable(id, t);
      if (fullDoc) this.rememberDoc(t, id, fullDoc);
    });
  }

  normalizeId(table: string, id: string): string | null {
    if (typeof id !== "string" || !/^[a-z0-9]{32}$/.test(id)) return null;
    return this.tableOfSync(id) === assertTable(table) ? id : null;
  }
}

export class PostgresDatabaseWriter extends PostgresDatabaseReader {
  mintId(table: string): string {
    return mintDataId(assertTable(table));
  }

  async insert(table: string, value: Record<string, unknown>): Promise<string> {
    const name = assertTable(table);
    return this.insertWithId(name, mintDataId(name), value);
  }

  async insertWithId(table: string, id: string, value: Record<string, unknown>): Promise<string> {
    const name = assertTable(table);
    const doc: Doc = { ...value, _id: id, _creationTime: Date.now() };
    await this.writeInsertWithDocumentId(name, doc);
    this.rememberTable(doc._id, name);
    this.rememberDoc(name, doc._id, doc);
    return doc._id;
  }

  private applyPatchToCachedDoc(table: TableName, id: string, value: Record<string, unknown>): void {
    if (!CACHED_TABLES.has(table)) return;
    const cached = this.docCache.get(id);
    if (!cached) return;
    const next: Doc = { ...cached };
    for (const [field, entry] of Object.entries(value)) {
      if (field === "_id" || field === "_creationTime") continue;
      if (entry === undefined) delete next[field];
      else next[field] = structuredClone(entry);
    }
    this.docCache.set(id, next);
  }

  private buildPatchSql(table: TableName, value: Record<string, unknown>) {
    const specs = tableColumns[table] as Record<string, ColumnSpec>;
    const fields = Object.keys(value).filter((key) => key !== "_id" && key !== "_creationTime");
    const unknownFields = fields.filter((field) => !specs[field]);
    if (unknownFields.length) {
      throw new Error(`Document for ${table} carries fields the schema does not declare: ${unknownFields.join(", ")}`);
    }
    const assignments: string[] = [];
    const params: unknown[] = [];
    for (const field of fields) {
      if (value[field] === undefined) {
        if (!specs[field].optional) throw new Error(`Field ${table}.${field} is required but absent`);
        assignments.push(`${quote(field)} = NULL`);
        continue;
      }
      const encoded = encodeField(table, field, encodeDocumentValue(value[field]));
      params.push(typeof encoded === "number" && Object.is(encoded, -0) ? "-0" : encoded);
      assignments.push(`${quote(field)} = $${params.length}${specs[field].kind === "jsonb" ? "::jsonb" : ""}`);
    }
    return { assignments, params };
  }

  async patch(idOrTable: string, idOrValue: string | Record<string, unknown>, maybeValue?: Record<string, unknown>): Promise<void> {
    const id = typeof idOrValue === "string" ? idOrValue : idOrTable;
    const value = (typeof idOrValue === "string" ? maybeValue : idOrValue) ?? {};
    const table = typeof idOrValue === "string" ? assertTable(idOrTable) : await this.tableOf(id);
    if (!table) throw new Error(`Cannot patch missing document ${id}`);
    const { assignments, params } = this.buildPatchSql(table, value);
    params.push(id);
    if (table === "effectIndexArticles") {
      await lockLocalizedPublicationIndexes(this.client);
    }
    const result = assignments.length
      ? await this.client.query(`UPDATE ${quote(table)} SET ${assignments.join(", ")} WHERE "_id" = $${params.length}`, params)
      : await this.client.query(`SELECT "_id" FROM ${quote(table)} WHERE "_id" = $1 FOR UPDATE`, params);
    if (!result.rowCount) throw new Error(`Document ${id} does not exist in ${table}`);
    this.applyPatchToCachedDoc(table, id, value);
    if (assignments.length && table === "effectIndexArticles") {
      await refreshLocalizedPublicationIndexes(this.client, { publicationId: id });
    }
  }

  async patchMany(table: string, ids: readonly string[], value: Record<string, unknown>): Promise<number> {
    const name = assertTable(table);
    const uniqueIds = [...new Set(ids)];
    if (!uniqueIds.length) return 0;
    const { assignments, params } = this.buildPatchSql(name, value);
    if (!assignments.length) return uniqueIds.length;
    params.push(uniqueIds);
    const result = await this.client.query(
      `UPDATE ${quote(name)} SET ${assignments.join(", ")} WHERE "_id" = ANY($${params.length}::text[])`,
      params,
    );
    for (const id of uniqueIds) this.applyPatchToCachedDoc(name, id, value);
    return result.rowCount ?? 0;
  }

  async replace(idOrTable: string, idOrValue: string | Record<string, unknown>, maybeValue?: Record<string, unknown>): Promise<void> {
    const id = typeof idOrValue === "string" ? idOrValue : idOrTable;
    const value = (typeof idOrValue === "string" ? maybeValue : idOrValue) ?? {};
    const table = typeof idOrValue === "string" ? assertTable(idOrTable) : await this.tableOf(id);
    if (!table) throw new Error(`Cannot replace missing document ${id}`);
    const current = await this.lockedGet(table, id);
    const next: Doc = { ...value, _id: current._id, _creationTime: current._creationTime };
    await this.write(table, next, "update");
    this.rememberDoc(table, id, next);
  }

  async delete(idOrTable: string, maybeId?: string): Promise<void> {
    const id = maybeId ?? idOrTable;
    const table = maybeId ? assertTable(idOrTable) : await this.tableOf(id);
    if (!table) throw new Error(`Cannot delete missing document ${id}`);
    await this.client.query(
      `WITH deleted AS (DELETE FROM ${quote(table)} WHERE "_id" = $1) DELETE FROM "documentIds" WHERE "_id" = $1`,
      [id],
    );
    this.rememberTable(id, null);
    this.rememberDoc(table, id, null);
  }

  private async writeInsertWithDocumentId(table: TableName, doc: Doc): Promise<void> {
    const row = toRow(table, doc);
    const columns = Object.keys(row);
    const params = columns.map((c) => {
      const v = row[c];
      return typeof v === "number" && Object.is(v, -0) ? "-0" : v;
    });
    const placeholders = columns.map((c, i) => `$${i + 1}${(tableColumns[table] as Record<string, ColumnSpec>)[c].kind === "jsonb" ? "::jsonb" : ""}`);
    params.push(table);
    await this.client.query(
      `WITH inserted AS (INSERT INTO ${quote(table)} (${columns.map(quote).join(", ")}) VALUES (${placeholders.join(", ")}) RETURNING "_id") INSERT INTO "documentIds" ("_id", "table") SELECT "_id", $${params.length} FROM inserted`,
      params,
    );
    if (table === "effectIndexArticles") {
      await refreshLocalizedPublicationIndexes(this.client, { publicationId: doc._id });
    }
  }

  private async lockedGet(table: TableName, id: string): Promise<Doc> {
    if (table === "effectIndexArticles") {
      await lockLocalizedPublicationIndexes(this.client);
    }
    const result = await this.client.query(
      `SELECT ${losslessSelectList(table)} FROM ${quote(table)} WHERE "_id" = $1 FOR UPDATE`,
      [id],
    );
    const row = result.rows[0] as Record<string, unknown> | undefined;
    if (!row) throw new Error(`Document ${id} does not exist in ${table}`);
    return fromRow(table, row);
  }

  private async write(table: TableName, doc: Doc, mode: "insert" | "update"): Promise<void> {
    const row = toRow(table, doc);
    const columns = Object.keys(row);
    const params = columns.map((c) => {
      const v = row[c];
      return typeof v === "number" && Object.is(v, -0) ? "-0" : v;
    });
    if (mode === "insert") {
      const placeholders = columns.map((c, i) => `$${i + 1}${(tableColumns[table] as Record<string, ColumnSpec>)[c].kind === "jsonb" ? "::jsonb" : ""}`);
      await this.client.query(
        `INSERT INTO ${quote(table)} (${columns.map(quote).join(", ")}) VALUES (${placeholders.join(", ")})`,
        params,
      );
      if (table === "effectIndexArticles") {
        await refreshLocalizedPublicationIndexes(this.client, { publicationId: doc._id });
      }
      return;
    }
    const assignments = columns
      .filter((c) => c !== "_id")
      .map((c) => `${quote(c)} = $${columns.indexOf(c) + 1}${(tableColumns[table] as Record<string, ColumnSpec>)[c].kind === "jsonb" ? "::jsonb" : ""}`);
    await this.client.query(
      `UPDATE ${quote(table)} SET ${assignments.join(", ")} WHERE "_id" = $${columns.indexOf("_id") + 1}`,
      params,
    );
    if (table === "effectIndexArticles") {
      await refreshLocalizedPublicationIndexes(this.client, { publicationId: doc._id });
    }
  }
}
