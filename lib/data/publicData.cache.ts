import { AsyncLocalStorage } from "node:async_hooks";
import { createHash, randomUUID } from "node:crypto";
import { unstable_cache } from "next/cache";
import { resolveRuntimePostgresTarget } from "../postgres/runtime/target";
import {
  PUBLIC_DATA_CACHE_TAGS,
  PUBLIC_SUBSTANCE_CONTENT_TAG,
  PUBLIC_SUBSTANCE_LISTS_TAG,
} from "./publicData.cacheTags";

export const PUBLIC_DATA_CACHE_REVALIDATE_SECONDS = 900;

const MAX_PUBLIC_CACHE_BYTES = 1_800_000;

let postgresTargetUrl: string | undefined;
let postgresTargetIdentity = "";

function getPostgresCacheTarget(): string {
  const { url } = resolveRuntimePostgresTarget();
  if (url !== postgresTargetUrl) {
    postgresTargetIdentity = `postgres:${createHash("sha256").update(url).digest("hex")}`;
    postgresTargetUrl = url;
  }
  return postgresTargetIdentity;
}

// The context outside every publicDataCache callback now running.
const outsideCachedReads = new AsyncLocalStorage<ReturnType<typeof AsyncLocalStorage.snapshot>>();

let bypassForCorpusCapture = false;

// The corpus snapshot script runs these readers outside Next, where
// unstable_cache has no incremental cache to write to.
export function setPublicDataCacheBypassForCorpusCapture(enabled: boolean): void {
  bypassForCorpusCapture = enabled;
}

type PublicCachedValue<Result> =
  | { cacheable: true; value: Result }
  | { cacheable: false };

export function publicDataCache<Args extends unknown[], Result>(
  callback: (...args: Args) => Promise<Result>,
  keyParts: string[],
  options: {
    revalidate?: number | false;
    tags?: string[] | ((...args: Args) => string[]);
    awaitRefresh?: boolean;
  },
): (...args: Args) => Promise<Result> {
  const callbackKey = callback.toString();
  const { awaitRefresh, ...cacheOptions } = options;
  return async (...args) => {
    if (bypassForCorpusCapture) return callback(...args);
    const target = getPostgresCacheTarget();
    const tags = typeof options.tags === "function" ? options.tags(...args) : options.tags;
    let currentRead: Promise<Result> | undefined;
    const outside = outsideCachedReads.getStore() ?? AsyncLocalStorage.snapshot();
    const cached = await outsideCachedReads.run(outside, () => unstable_cache(async (...values: Args): Promise<PublicCachedValue<Result>> => {
      const result = await (currentRead ??= callback(...values));
      const entry = { cacheable: true as const, value: result };
      const bytes = Buffer.byteLength(JSON.stringify(JSON.stringify(entry)), "utf8");
      if (bytes > MAX_PUBLIC_CACHE_BYTES) {
        console.warn(`public-data-cache: skipped ${keyParts.join("/")} at ${bytes} bytes (limit ${MAX_PUBLIC_CACHE_BYTES})`);
        return { cacheable: false };
      }
      return entry;
    }, [...keyParts, target, callbackKey], { ...cacheOptions, tags })(...args));
    if (awaitRefresh && cached.cacheable && currentRead) {
      await currentRead.catch(() => undefined);
    }
    if (cached.cacheable) return cached.value;
    return currentRead ??= callback(...args);
  };
}

export type PublicDerivedCacheIdentity = "library" | "search";

const getPublicLibraryRevision = publicDataCache(
  async () => randomUUID(),
  ["data-public-derived-library-revision-v2"],
  {
    revalidate: false,
    tags: [
      PUBLIC_DATA_CACHE_TAGS.all,
      PUBLIC_SUBSTANCE_CONTENT_TAG,
      PUBLIC_SUBSTANCE_LISTS_TAG,
      PUBLIC_DATA_CACHE_TAGS.layouts,
    ],
  },
);

export const PUBLIC_SEARCH_SOURCE_TAGS = [
  PUBLIC_DATA_CACHE_TAGS.all,
  PUBLIC_SUBSTANCE_CONTENT_TAG,
  PUBLIC_SUBSTANCE_LISTS_TAG,
  PUBLIC_DATA_CACHE_TAGS.layouts,
  PUBLIC_DATA_CACHE_TAGS.effects,
  PUBLIC_DATA_CACHE_TAGS.reports,
  PUBLIC_DATA_CACHE_TAGS.contributors,
];

const getPublicSearchRevision = publicDataCache(
  async () => randomUUID(),
  ["data-public-derived-search-revision-v2"],
  { revalidate: false, tags: PUBLIC_SEARCH_SOURCE_TAGS },
);

// Next skips the lookup when one cached read runs inside another but still stores
// the result, so a revision read there would replace the shared one and make every
// server rebuild its library and search index.
export async function getPublicDerivedCacheIdentity(
  identity: PublicDerivedCacheIdentity,
): Promise<string> {
  const read = identity === "library" ? getPublicLibraryRevision : getPublicSearchRevision;
  const outside = outsideCachedReads.getStore();
  return outside ? outside(read) : read();
}
