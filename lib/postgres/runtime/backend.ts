import "server-only";

import { PostgresClient, type PostgresRuntimeClient } from "./client";
import { activeBuildCorpusSnapshot, createBuildCorpusSnapshotClient, type BuildCorpusSnapshot } from "./buildCorpusSnapshot";

import { requirePostgresBackend, resolveRuntimePostgresTarget, type DataBackend } from "./target";

export type { DataBackend };

export function getDataBackend(): DataBackend {
  return requirePostgresBackend();
}

let cached: PostgresClient | null = null;
let cachedUrl: string | null = null;
let snapshotClient: { snapshot: BuildCorpusSnapshot; client: PostgresRuntimeClient } | null = null;
let captureClient: PostgresRuntimeClient | null = null;

// scripts/build/snapshot-public-corpus.ts routes every read through its one
// read-only transaction while it records the public corpus.
export function setPostgresClientForCorpusCapture(client: PostgresRuntimeClient | null): void {
  captureClient = client;
}

function buildSnapshotClient(): PostgresRuntimeClient | null {
  const snapshot = activeBuildCorpusSnapshot();
  if (!snapshot) return null;
  if (snapshotClient?.snapshot !== snapshot) {
    snapshotClient = { snapshot, client: createBuildCorpusSnapshotClient(snapshot) };
  }
  return snapshotClient.client;
}

export function getPostgresClient(): PostgresRuntimeClient {
  if (captureClient) return captureClient;
  const replay = buildSnapshotClient();
  if (replay) return replay;
  const { url } = resolveRuntimePostgresTarget();
  if (!cached || cachedUrl !== url) {
    cached = PostgresClient.fromUrl(url);
    cachedUrl = url;
  }
  return cached;
}

let authCached: PostgresClient | null = null;
let authCachedUrl: string | null = null;

export function getAuthPostgresClient(): PostgresClient {
  const { url } = resolveRuntimePostgresTarget();
  if (!authCached || authCachedUrl !== url) {
    authCached = PostgresClient.fromUrl(url, 1);
    authCachedUrl = url;
  }
  return authCached;
}
