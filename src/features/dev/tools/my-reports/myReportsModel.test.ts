import { afterEach, describe, expect, it, vi } from "vitest";
import { UNREADABLE_RESPONSE } from "../devFetch";
import { fetchMySubmissions, fetchOwnedReports } from "./myReportsModel";

afterEach(() => vi.unstubAllGlobals());

const report = { id: "1", slug: "one", title: "One", createdAt: 1700000000000 };
const submission = { id: "2", title: "Two", status: "accepted", submitted_at: "2026-01-10T12:00:00Z" };

describe.each([
  { key: "reports", load: fetchOwnedReports, valid: report, badFields: [
    { id: "" }, { title: 1 }, { slug: null }, { tripDate: 7 }, { createdAt: "today" }, { createdAt: 1e20 },
  ] },
  { key: "submissions", load: fetchMySubmissions, valid: submission, badFields: [
    { id: 0 }, { title: null }, { status: "spam" }, { status: "unknown" }, { submitted_at: "invalid" },
    { decided_at: "invalid" }, { public_reason: {} }, { report_slug: 1 },
  ] },
])("$key history", ({ key, load, valid, badFields }) => {
  it("accepts an explicitly empty array", async () => {
    vi.stubGlobal("fetch", async () => Response.json({ ok: true, [key]: [] }));
    await expect(load()).resolves.toEqual([]);
  });

  it("rejects unreadable, missing and malformed lists", async () => {
    for (const body of ["", "<html>", "null", "[]", "{}", JSON.stringify({ [key]: {} }), JSON.stringify({ ok: false, [key]: [] })]) {
      vi.stubGlobal("fetch", async () => new Response(body));
      await expect(load()).rejects.toThrow(UNREADABLE_RESPONSE);
    }
  });

  it("rejects the whole list when a row is malformed", async () => {
    for (const row of [null, {}, ...badFields.map((fields) => ({ ...valid, ...fields }))]) {
      vi.stubGlobal("fetch", async () => Response.json({ [key]: [valid, row] }));
      await expect(load()).rejects.toThrow(UNREADABLE_RESPONSE);
    }
  });
});
