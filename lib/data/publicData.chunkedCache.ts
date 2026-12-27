import "server-only";

import { createHash } from "node:crypto";
import { publicDataCache } from "./publicData.cache";

type ChunkedCacheOptions<Args extends unknown[]> = {
  revalidate: number | false;
  tags: (...args: Args) => string[];
  chunkSize: number;
};

type Manifest<Shell> = { version: string; chunks: number; shell: Shell };
type Chunk<Item> = { version: string; items: Item[] };

const versionOf = (value: unknown) => createHash("sha256").update(JSON.stringify(value)).digest("hex");

export function chunkPublicCacheValue<Shell, Item>(
  parts: { shell: Shell; items: Item[]; version: string },
  chunkSize: number,
): { manifest: Manifest<Shell>; chunks: Chunk<Item>[] } {
  const count = Math.ceil(parts.items.length / chunkSize);
  return {
    manifest: { version: parts.version, chunks: count, shell: parts.shell },
    chunks: Array.from({ length: count }, (_, index) => ({
      version: parts.version,
      items: parts.items.slice(index * chunkSize, (index + 1) * chunkSize),
    })),
  };
}

export function splitPublicCacheValue<Value, Shell, Item>(
  value: Value,
  split: (value: Value) => { shell: Shell; items: Item[] },
  chunkSize: number,
) {
  const parts = split(value);
  return { ...parts, version: versionOf([chunkSize, parts.shell, parts.items]) };
}

export function publicDataChunkedCache<Args extends unknown[], Value, Shell, Item>(
  read: (...args: Args) => Promise<Value | null>,
  keyParts: string[],
  split: (value: Value) => { shell: Shell; items: Item[] },
  join: (shell: Shell, items: Item[]) => Value,
  options: ChunkedCacheOptions<Args>,
): (...args: Args) => Promise<Value | null> {
  return async (...args: Args) => {
    // One fill takes its manifest and every chunk from a single read. The read
    // is not shared between calls: one that began before an edit would be
    // stored again after the edit had expired the cache.
    let parts: ReturnType<typeof readParts> | undefined;
    const readParts = async () => {
      const value = await read(...args);
      return value === null ? null : splitPublicCacheValue(value, split, options.chunkSize);
    };
    const readOnce = () => (parts ??= readParts());

    const readManifest = publicDataCache(async (..._args: Args): Promise<Manifest<Shell> | null> => {
      const value = await readOnce();
      return value ? chunkPublicCacheValue(value, options.chunkSize).manifest : null;
    }, [...keyParts, "manifest"], { revalidate: options.revalidate, awaitRefresh: true, tags: options.tags });

    // The version in a chunk's key is a hash of the content, so a chunk is
    // never out of date and needs no timer. The manifest keeps the timer.
    const readChunk = publicDataCache(async (version: string, index: number, ..._args: Args): Promise<Chunk<Item>> => {
      const value = await readOnce();
      const chunk = value?.version === version ? chunkPublicCacheValue(value, options.chunkSize).chunks[index] : undefined;
      if (!chunk) throw new Error(`${keyParts.join("/")}: chunk ${index} changed since manifest ${version}`);
      return chunk;
    }, [...keyParts, "chunk"], { revalidate: false, tags: (_version, _index, ...rest) => options.tags(...rest) });

    const manifest = await readManifest(...args);
    if (!manifest) return null;
    const chunks = await Promise.all(Array.from({ length: manifest.chunks }, (_, index) => readChunk(manifest.version, index, ...args).catch(() => null)));
    if (chunks.every((chunk) => chunk?.version === manifest.version)) {
      return join(manifest.shell, chunks.flatMap((chunk) => chunk!.items));
    }
    const fresh = await readOnce();
    return fresh ? join(fresh.shell, fresh.items) : null;
  };
}
