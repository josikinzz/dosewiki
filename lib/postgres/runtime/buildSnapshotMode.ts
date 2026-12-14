export const BUILD_CORPUS_SNAPSHOT_ENV = "DOSEWIKI_BUILD_CORPUS_SNAPSHOT";

const PRODUCTION_BUILD_PHASE = "phase-production-build";

type ModeEnv = Record<string, string | undefined>;

export function buildCorpusSnapshotPath(env: ModeEnv = process.env): string | null {
  if (env.NEXT_PHASE !== PRODUCTION_BUILD_PHASE) return null;
  const value = env[BUILD_CORPUS_SNAPSHOT_ENV]?.trim();
  return value ? value : null;
}

export function isBuildCorpusSnapshotMode(env: ModeEnv = process.env): boolean {
  return buildCorpusSnapshotPath(env) !== null;
}

export function assertLiveDatabaseAllowed(env: ModeEnv = process.env): void {
  if (isBuildCorpusSnapshotMode(env)) {
    throw new Error(
      `Postgres access is disabled during next build while ${BUILD_CORPUS_SNAPSHOT_ENV} is set. ` +
        "Every build-time read must come from the public corpus snapshot; add the missing read to " +
        "scripts/build/snapshot-public-corpus.ts instead of opening a database connection.",
    );
  }
}
