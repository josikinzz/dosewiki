import { describe, expect, it, vi } from "vitest";

vi.mock("./auth", () => ({ requireRole: vi.fn() }));

import { deleteAuditedRowHandler } from "./replicationAuditedDeletion";

type StoredRow = {
  _id: string;
  slug: string;
  title: string;
  artist: string;
  storage_id?: string;
  r2_key?: string;
};

function storage(row: StoredRow, effectGalleryOrder: string[] = []) {
  const deleted: string[] = [];
  const patches: { id: string; patch: Record<string, unknown> }[] = [];
  const tables: Record<string, unknown[]> = {
    subjectiveEffects: [{ _id: "effect-1", gallery_order: effectGalleryOrder }],
  };
  const read = (table: string) => ({
    collect: async () => tables[table] ?? [],
    withIndex: () => ({ collect: async () => tables[table] ?? [] }),
  });
  const ctx = {
    db: {
      get: async (id: string) => (id === row._id && !deleted.includes(id) ? row : null),
      query: read,
      patch: async (id: string, patch: Record<string, unknown>) => {
        patches.push({ id, patch });
      },
      delete: async (id: string) => {
        deleted.push(id);
      },
    },
  };
  return { ctx, deleted, patches };
}

const R2_ROW: StoredRow = {
  _id: "r2-row",
  slug: "r2-native-work",
  title: "R2 Native Work",
  artist: "Example Artist",
  r2_key: "media/sha256/ab/abcdef.webp",
};

const LEGACY_ROW: StoredRow = {
  _id: "legacy-row",
  slug: "legacy-work",
  title: "Legacy Work",
  artist: "Example Artist",
  storage_id: "storage-1",
  r2_key: "media/sha256/cd/cdef01.webp",
};

function argsFor(row: StoredRow, identity: Record<string, unknown>) {
  return {
    id: row._id,
    expectedSlug: row.slug,
    expectedTitle: row.title,
    expectedArtist: row.artist,
    requireDuplicate: false,
    ...identity,
  };
}

const invoke = (ctx: unknown, args: Record<string, unknown>) =>
  deleteAuditedRowHandler(ctx as never, args as never);

describe("audited replication deletion", () => {
  it("deletes an R2-native row only when its stored R2 key matches, and clears its gallery reference", async () => {
    const state = storage(R2_ROW, ["other-work", R2_ROW.slug]);

    await expect(
      invoke(state.ctx, argsFor(R2_ROW, { expectedR2Key: "media/sha256/ff/other.webp" })),
    ).rejects.toThrow(/precondition failed/);
    expect(state.deleted).toEqual([]);

    const result = await invoke(state.ctx, argsFor(R2_ROW, { expectedR2Key: R2_ROW.r2_key }));

    expect(result).toMatchObject({ deleted: true, slug: R2_ROW.slug });
    expect(state.deleted).toEqual([R2_ROW._id]);
    expect(state.patches).toEqual([{ id: "effect-1", patch: { gallery_order: ["other-work"] } }]);
  });

  it("refuses a deletion that names no media identity", async () => {
    const state = storage(R2_ROW);

    await expect(invoke(state.ctx, argsFor(R2_ROW, {}))).rejects.toThrow(/precondition failed/);
    await expect(invoke(state.ctx, argsFor(R2_ROW, { expectedR2Key: "" }))).rejects.toThrow(
      /precondition failed/,
    );
    expect(state.deleted).toEqual([]);
  });

  it("refuses to delete a legacy-storage row by its R2 key alone or with the wrong storage id", async () => {
    const state = storage(LEGACY_ROW);

    await expect(
      invoke(state.ctx, argsFor(LEGACY_ROW, { expectedR2Key: LEGACY_ROW.r2_key })),
    ).rejects.toThrow(/precondition failed/);
    await expect(
      invoke(state.ctx, argsFor(LEGACY_ROW, { expectedStorageId: "storage-2" })),
    ).rejects.toThrow(/precondition failed/);
    expect(state.deleted).toEqual([]);

    await invoke(state.ctx, argsFor(LEGACY_ROW, { expectedStorageId: LEGACY_ROW.storage_id }));
    expect(state.deleted).toEqual([LEGACY_ROW._id]);
  });
});
