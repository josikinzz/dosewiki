import "server-only";

import { AsyncLocalStorage } from "node:async_hooks";
import { createHash } from "node:crypto";
import { gunzipSync, gzipSync } from "node:zlib";
import { after } from "next/server";
import { publicDataCache } from "../data/publicData.cache";

const MEMO_MS = 60_000;

export const EDITOR_WARM_START_SECONDS = 86_400;

const insideNextServer = () => Boolean(process.env.NEXT_RUNTIME);

const deploymentKey = () => `deployment:${process.env.VERCEL_DEPLOYMENT_ID ?? process.env.NEXT_DEPLOYMENT_ID ?? "local"}`;

export function sharedEditorRead<Args extends unknown[], Result>(
  read: (...args: Args) => Promise<Result>,
  keyParts: string[],
  revalidateSeconds: number,
): (...args: Args) => Promise<Result> {
  const cached = publicDataCache(read, [...keyParts, deploymentKey()], { revalidate: revalidateSeconds });
  return (...args) => (insideNextServer() ? cached(...args) : read(...args));
}

const peeking = new AsyncLocalStorage<true>();

class SharedEntryMissing extends Error {}

export type SharedPackedEditorRead<Args extends unknown[], Result> = {
  (...args: Args): Promise<Result>;
  peek(...args: Args): Promise<Result | undefined>;
};

export function sharedPackedEditorRead<Args extends unknown[], Result>(
  read: (...args: Args) => Promise<Result>,
  keyParts: string[],
  revalidateSeconds: number | false,
): SharedPackedEditorRead<Args, Result> {
  const version = createHash("sha256").update(read.toString()).digest("hex").slice(0, 16);
  const cached = publicDataCache(
    async (...args: Args) => {
      if (peeking.getStore()) throw new SharedEntryMissing();
      return gzipSync(JSON.stringify(await read(...args))).toString("base64");
    },
    [...keyParts, version, deploymentKey()],
    { revalidate: revalidateSeconds },
  );
  const unpack = (packed: string) => JSON.parse(gunzipSync(Buffer.from(packed, "base64")).toString("utf8")) as Result;
  const shared = async (...args: Args) => (insideNextServer() ? unpack(await cached(...args)) : read(...args));
  shared.peek = async (...args: Args): Promise<Result | undefined> => {
    if (!insideNextServer()) return undefined;
    try {
      return unpack(await peeking.run(true, () => cached(...args)));
    } catch (error) {
      if (error instanceof SharedEntryMissing) return undefined;
      throw error;
    }
  };
  return shared;
}

export function afterEditorResponse(label: string, task: () => Promise<unknown>): void {
  const run = () => task().then(() => undefined, (error: unknown) => console.error(`${label} failed`, error));
  try {
    after(run);
  } catch {
    void run();
  }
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
