import "server-only";

import { publicDataCache } from "../data/publicData.cache";
import { publicDataChunkedCache } from "../data/publicData.chunkedCache";

const MEMO_MS = 60_000;

const insideNextServer = () => Boolean(process.env.NEXT_RUNTIME);

export function sharedEditorRead<Args extends unknown[], Result>(
  read: (...args: Args) => Promise<Result>,
  keyParts: string[],
  revalidateSeconds: number,
): (...args: Args) => Promise<Result> {
  const cached = publicDataCache(read, keyParts, { revalidate: revalidateSeconds });
  return (...args) => (insideNextServer() ? cached(...args) : read(...args));
}

export function sharedEditorListRead<Args extends unknown[], Item>(
  read: (...args: Args) => Promise<Item[]>,
  keyParts: string[],
  revalidateSeconds: number,
  chunkSize: number,
): (...args: Args) => Promise<Item[]> {
  const cached = publicDataChunkedCache<Args, Item[], null, Item>(
    read,
    keyParts,
    (items) => ({ shell: null, items }),
    (_shell, items) => items,
    { revalidate: revalidateSeconds, tags: () => [], chunkSize },
  );
  return async (...args) => (insideNextServer() ? (await cached(...args)) ?? read(...args) : read(...args));
}

export function memoizedEditorRead<Result>(read: () => Promise<Result>): () => Promise<Result> {
  let memo: { at: number; value: Promise<Result> } | null = null;
  return () => {
    if (!insideNextServer()) return read();
    if (memo && Date.now() - memo.at < MEMO_MS) return memo.value;
    const entry = { at: Date.now(), value: read() };
    memo = entry;
    entry.value.catch(() => {
      if (memo === entry) memo = null;
    });
    return entry.value;
  };
}
