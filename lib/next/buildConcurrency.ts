export type BuildConcurrency = {
  cpus: number;
  staticGenerationMaxConcurrency: number;
};

export type BuildConcurrencyEnv = Record<string, string | undefined> & {
  DOSEWIKI_BUILD_WORKERS?: string;
  DOSEWIKI_BUILD_PAGES_PER_WORKER?: string;
  DOSEWIKI_BUILD_CORPUS_SNAPSHOT?: string;
};

export const BUILD_CONCURRENCY_DEFAULTS: Readonly<BuildConcurrency> = Object.freeze({
  cpus: 4,
  staticGenerationMaxConcurrency: 1,
});

// With the public corpus snapshot every build-time read is in memory, so
// static generation is CPU-bound instead of database-bound.
export const SNAPSHOT_BUILD_CONCURRENCY_DEFAULTS: Readonly<BuildConcurrency> = Object.freeze({
  cpus: 6,
  staticGenerationMaxConcurrency: 4,
});

export const BUILD_CONCURRENCY_LIMITS: Readonly<BuildConcurrency> = Object.freeze({
  cpus: 16,
  staticGenerationMaxConcurrency: 8,
});

function clampedInteger(raw: string | undefined, limit: number, fallback: number): number {
  const text = raw?.trim() ?? "";
  if (!/^\d+$/.test(text)) return fallback;
  const value = Number(text);
  if (value < 1 || value > limit) return fallback;
  return value;
}

export function resolveBuildConcurrency(env: BuildConcurrencyEnv = process.env): BuildConcurrency {
  const defaults = env.DOSEWIKI_BUILD_CORPUS_SNAPSHOT?.trim()
    ? SNAPSHOT_BUILD_CONCURRENCY_DEFAULTS
    : BUILD_CONCURRENCY_DEFAULTS;
  return {
    cpus: clampedInteger(env.DOSEWIKI_BUILD_WORKERS, BUILD_CONCURRENCY_LIMITS.cpus, defaults.cpus),
    staticGenerationMaxConcurrency: clampedInteger(
      env.DOSEWIKI_BUILD_PAGES_PER_WORKER,
      BUILD_CONCURRENCY_LIMITS.staticGenerationMaxConcurrency,
      defaults.staticGenerationMaxConcurrency,
    ),
  };
}
