import { randomBytes } from "node:crypto";
import { gunzipSync } from "node:zlib";
import { expect, it, vi } from "vitest";
import { compressedDocument } from "./compressedDocument";

const store = vi.hoisted(() => new Map<string, unknown>());
vi.mock("@vercel/functions", () => ({
  getCache: () => ({
    get: async (key: string) => store.get(key),
    set: async (key: string, value: unknown) => store.set(key, value),
  }),
}));

it("shares a cold build, reassembles chunks and rebuilds if a chunk is corrupt or missing", async () => {
  const json = JSON.stringify({ title: randomBytes(800_000).toString("base64") });
  const build = vi.fn(async () => ({ count: 1, json }));
  const load = () => compressedDocument("example", build);
  const [first, concurrent] = await Promise.all([load(), load()]);
  expect(first).toBe(concurrent);
  expect(first.parts.length).toBeGreaterThan(1);
  const check = async () => expect(gunzipSync(Buffer.concat((await load()).parts)).toString()).toBe(json);
  await check();
  expect(build).toHaveBeenCalledTimes(1);
  const key = [...store.keys()].find((entry) => entry.endsWith(":0"))!;
  store.set(key, "AAAA");
  await check();
  store.delete(key);
  await check();
  expect(build).toHaveBeenCalledTimes(3);
});

it("allows retry after a rejected read without caching an empty dataset", async () => {
  const build = vi.fn().mockRejectedValueOnce(new Error("unavailable")).mockResolvedValue({ count: 1, json: "[1]" });
  await expect(compressedDocument("retry", build)).rejects.toThrow("unavailable");
  expect((await compressedDocument("retry", build)).count).toBe(1);
});
