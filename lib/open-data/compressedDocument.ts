import "server-only";

import { getCache } from "@vercel/functions";
import { createHash } from "node:crypto";
import { promisify } from "node:util";
import { gzip } from "node:zlib";

const compress = promisify(gzip);
const cache = getCache({
  namespace: `open-data-v1-${process.env.VERCEL_DEPLOYMENT_ID ?? "local"}`,
  keyHashFunction: (key) => createHash("sha256").update(key).digest("hex"),
});
const partBytes = 700_000;
const ttl = 86400;
const pending = new Map<string, Promise<CompressedDocument>>();

type Manifest = { count: number; bytes: number; revision: string; digest: string; length: number };
export type CompressedDocument = Omit<Manifest, "digest" | "length"> & { parts: Buffer[] };

async function batches<T>(length: number, operation: (index: number) => Promise<T>) {
  const results: T[] = [];
  for (let start = 0; start < length; start += 4) {
    results.push(...await Promise.all(Array.from({ length: Math.min(4, length - start) }, (_, i) => operation(start + i))));
  }
  return results;
}

async function read(name: string): Promise<CompressedDocument | null> {
  const manifest = await cache.get(name) as Manifest | null;
  if (!manifest || !Number.isSafeInteger(manifest.length) || manifest.length < 1 || manifest.length > 128) return null;
  const { count, bytes, revision, digest, length } = manifest;
  const parts = await batches(length, async (index) => {
    const encoded = await cache.get(`${digest}:${index}`);
    if (typeof encoded !== "string") throw new Error("Incomplete archive");
    return Buffer.from(encoded, "base64");
  });
  const hash = createHash("sha256");
  for (const part of parts) hash.update(part);
  return hash.digest("hex") === digest ? { count, bytes, revision, parts } : null;
}

type Build = () => Promise<{ count: number; json: string }>;

async function load(name: string, build: Build): Promise<CompressedDocument> {
  const cached = await read(name).catch(() => null);
  if (cached) return cached;
  const { count, json } = await build();
  const bytes = Buffer.byteLength(json);
  const revision = createHash("sha256").update(json).digest("hex");
  const body = await compress(json);
  const digest = createHash("sha256").update(body).digest("hex");
  const length = Math.ceil(body.length / partBytes);
  const parts = Array.from({ length }, (_, i) => body.subarray(i * partBytes, (i + 1) * partBytes));
  try {
    await batches(length, (index) => cache.set(`${digest}:${index}`, parts[index].toString("base64"), { ttl, name }));
    await cache.set(name, { count, bytes, revision, digest, length }, { ttl });
  } catch {
    console.warn("Unable to cache open data archive", name);
  }
  return { count, bytes, revision, parts };
}

export function compressedDocument(name: string, build: Build) {
  const existing = pending.get(name);
  if (existing) return existing;
  const result = load(name, build).finally(() => pending.delete(name));
  pending.set(name, result);
  return result;
}
