import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { PostgresClient } from "@server/postgres/runtime/client";
import { migratedPGlite, pglitePool } from "@/test/pglite";
import { roleSessionFor } from "@/test/routeSession";
import { POST } from "./route";
import { POST as approvePost } from "../approve/route";
import { POST as editPost } from "../edit/route";
import { POST as historyPost } from "../history/route";

vi.setConfig({ testTimeout: 30000 });
vi.mock("server-only", () => ({}));
const auth = vi.hoisted(() => ({ requireRoleSession: vi.fn() }));
vi.mock("@/lib/auth/requireEditorSession", () => auth);
vi.mock("@server/http/nextRateLimit", () => ({ enforceRateLimit: vi.fn(async () => null) }));
const seam = vi.hoisted(() => ({ client: null as unknown }));
vi.mock("@server/postgres/runtime/backend", () => ({
  getDataBackend: () => "postgres",
  getPostgresClient: () => seam.client,
}));

const LOCALE = "zh-Hans";
const actor = { email: "sin@example.test", glossaryLocales: [LOCALE] };
let database: PGlite;

const post = (path: string, body: unknown) =>
  new Request(`https://dev.dose.wiki/api/dev/translation-glossary/${path}`, {
    method: "POST",
    headers: { "content-type": "application/json", Origin: "https://dev.dose.wiki" },
    body: JSON.stringify(body),
  });
const confirm = (terms: Record<string, string>, extra: Record<string, unknown> = {}) =>
  POST(post("confirm", { locale: LOCALE, terms: Object.keys(terms), expectedRevisions: terms, ...extra }));

async function seedGlossary(term: string, target: string, status: "approved" | "draft", reviewedBy: string | null = "legacy-import") {
  await database.query(
    `INSERT INTO "translationGlossary" (locale, term, target, kind, status, source, reviewed_at, reviewed_by, retranslation_requested_at, updated_at)
     VALUES ($1,$2,$3,'effect-name',$4,'model',5,$5,5,10)`,
    [LOCALE, term, target, status, reviewedBy],
  );
}
const history = async (term: string) =>
  (await database.query<{ action: string; actor: string; reason: string; revision: number }>(
    `SELECT action, actor, reason, revision FROM "translationReviewHistory" WHERE locale = $1 AND source_id = $2 ORDER BY revision`,
    [LOCALE, term],
  )).rows;
const glossaryRow = async (term: string) =>
  (await database.query(`SELECT * FROM "translationGlossary" WHERE locale = $1 AND term = $2`, [LOCALE, term])).rows[0];

beforeAll(async () => {
  database = await migratedPGlite();
  seam.client = new PostgresClient(pglitePool(database));
}, 30000);
beforeEach(async () => {
  vi.stubEnv("DATA_WRITES_FROZEN", "0");
  auth.requireRoleSession.mockImplementation(roleSessionFor("translator", actor));
  await database.exec('TRUNCATE "translationGlossary", "translationReviewEntries", "translationReviewHistory";');
});
afterEach(() => vi.unstubAllEnvs());
afterAll(async () => database?.close());

describe("confirming live wording nobody has checked, over isolated Postgres", () => {
  it("refuses a stale revision and writes nothing", async () => {
    await seedGlossary("Euphoria", "欣快", "approved");
    const before = await glossaryRow("Euphoria");
    const response = await confirm({ Euphoria: "9:0" });
    expect(response.status).toBe(409);
    expect(await history("Euphoria")).toEqual([]);
    expect(await glossaryRow("Euphoria")).toEqual(before);
    expect((await database.query(`SELECT 1 FROM "translationReviewEntries"`)).rows).toEqual([]);
  });

  it("fails closed under DATA_WRITES_FROZEN=1", async () => {
    await seedGlossary("Euphoria", "欣快", "approved");
    vi.stubEnv("DATA_WRITES_FROZEN", "1");
    const response = await confirm({ Euphoria: "10:0" });
    expect(response.status).toBe(503);
    expect(await response.json()).toMatchObject({ code: "DATA_WRITES_FROZEN" });
    expect(await history("Euphoria")).toEqual([]);
    expect(await glossaryRow("Euphoria")).toMatchObject({ reviewed_by: "legacy-import", source: "model" });
  });

  it("requires the translator role, the assigned language, and expected revisions", async () => {
    await seedGlossary("Euphoria", "欣快", "approved");
    auth.requireRoleSession.mockImplementation(roleSessionFor("contributor"));
    expect((await confirm({ Euphoria: "10:0" })).status).toBe(403);
    auth.requireRoleSession.mockImplementation(roleSessionFor("translator", { ...actor, glossaryLocales: ["nl"] }));
    expect((await confirm({ Euphoria: "10:0" })).status).toBe(403);
    auth.requireRoleSession.mockImplementation(roleSessionFor("translator", actor));
    expect((await POST(post("confirm", { locale: LOCALE, terms: ["Euphoria"] }))).status).toBe(400);
    expect(await history("Euphoria")).toEqual([]);
  });
});

describe("term details over isolated Postgres", () => {
  const entry = async () =>
    (await database.query<{ revision: number; draft: Record<string, unknown> | null }>(
      `SELECT revision, draft FROM "translationReviewEntries" WHERE locale = $1 AND source_id = 'Euphoria'`,
      [LOCALE],
    )).rows[0];
  const save = async (body: Record<string, unknown>) => editPost(post("edit", { locale: LOCALE, term: "Euphoria", ...body }));

  it("approves details with the rendering, carries them into a rendering-only draft, and refuses a stale save", async () => {
    await seedGlossary("Euphoria", "欣快", "approved");
    const drafted = await save({ target: "欣快", expectedRevision: "10:0", variants: ["欣快感"], labelOnly: true });
    expect(drafted.status).toBe(200);
    const draftRow = (await drafted.json()).row;
    expect(draftRow).toMatchObject({ status: "draft", variants: ["欣快感"], label_only: true, approved_details: { variants: [], labelOnly: false } });
    expect(await glossaryRow("Euphoria")).toMatchObject({ variants: [], label_only: false });

    const approved = await approvePost(post("approve", { locale: LOCALE, terms: ["Euphoria"], expectedRevisions: { Euphoria: draftRow.revision } }));
    expect(approved.status).toBe(200);
    const live = (await approved.json()).rows[0];
    expect(await glossaryRow("Euphoria")).toMatchObject({ target: "欣快", variants: ["欣快感"], usage_note: "", reference: "", label_only: true, status: "approved" });

    const carried = await save({ target: "欣快状态", expectedRevision: live.revision });
    expect(carried.status).toBe(200);
    expect((await carried.json()).row).toMatchObject({ target: "欣快状态", variants: ["欣快感"], label_only: true });
    const before = await entry();
    expect(before.draft).toMatchObject({ target: "欣快状态", glossary: { variants: ["欣快感"], labelOnly: true } });
    const historyBefore = await history("Euphoria");

    const stale = await save({ target: "快感", expectedRevision: live.revision, variants: [] });
    expect(stale.status).toBe(409);
    expect(await entry()).toEqual(before);
    expect(await history("Euphoria")).toEqual(historyBefore);
    expect(await glossaryRow("Euphoria")).toMatchObject({ target: "欣快", variants: ["欣快感"], label_only: true });
  });

  it("keeps a term's current details when restoring a revision saved before details existed", async () => {
    await seedGlossary("Euphoria", "欣快", "approved");
    const approve = async (revision: string) =>
      (await (await approvePost(post("approve", { locale: LOCALE, terms: ["Euphoria"], expectedRevisions: { Euphoria: revision } }))).json()).rows[0];
    const plain = (await (await save({ target: "欣快感", expectedRevision: "10:0" })).json()).row;
    const first = await approve(plain.revision);
    const detailed = (await (await save({ target: "欣快感", expectedRevision: first.revision, variants: ["欣快"], labelOnly: true })).json()).row;
    const second = await approve(detailed.revision);

    const restored = await historyPost(post("history", { locale: LOCALE, term: "Euphoria", expectedRevision: second.revision, restoreRevision: 1 }));
    expect(restored.status).toBe(200);
    expect((await entry()).draft).toMatchObject({ target: "欣快感", glossary: { variants: ["欣快"], labelOnly: true } });
    expect(await glossaryRow("Euphoria")).toMatchObject({ target: "欣快感", variants: ["欣快"], label_only: true });
  });
});
