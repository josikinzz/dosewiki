import { beforeEach, expect, it, vi } from "vitest";

const shared = vi.hoisted(() => ({ entries: new Map<string, unknown>() }));
vi.mock("./publicData.cache", () => ({
  publicDataCache: (read: (...args: unknown[]) => Promise<unknown>, keyParts: string[]) => async (...args: unknown[]) => {
    const key = JSON.stringify([keyParts, args]);
    const known = shared.entries.get(key);
    await new Promise((resolve) => setTimeout(resolve, 5));
    if (known) return known;
    const value = await read(...args);
    shared.entries.set(key, value);
    return value;
  },
}));

import { publicDataChunkedCache } from "./publicData.chunkedCache";

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

beforeEach(() => shared.entries.clear());

function chunked(read: () => Promise<string[]>, chunkSize: number) {
  return publicDataChunkedCache(read, ["letters"], (items: string[]) => ({ shell: null, items }), (_shell, items) => items, {
    revalidate: 900,
    tags: () => [],
    chunkSize,
  });
}

it("reads again after an edit, even when two callers overlapped on the read before it", async () => {
  let stored = "old";
  const get = chunked(async () => { const value = stored; await wait(30); return [value]; }, 1);
  const first = get();
  await wait(33);
  shared.entries.clear();
  await Promise.all([first, get()]);

  stored = "new";
  shared.entries.clear();
  expect(await get()).toEqual(["new"]);
});

it("does not mix chunks stored under another chunk size", async () => {
  const letters = async () => ["a", "b", "c", "d", "e"];
  await chunked(letters, 4)();
  for (const entry of shared.entries.keys()) if (entry.includes("manifest")) shared.entries.delete(entry);
  expect(await chunked(letters, 2)()).toEqual(["a", "b", "c", "d", "e"]);
});

it("reads once for a whole fill and surfaces a failed read", async () => {
  const read = vi.fn(async () => ["a", "b", "c"]);
  expect(await chunked(read, 1)()).toEqual(["a", "b", "c"]);
  expect(read).toHaveBeenCalledTimes(1);
  shared.entries.clear();
  read.mockRejectedValueOnce(new Error("database down"));
  await expect(chunked(read, 1)()).rejects.toThrow("database down");
});
