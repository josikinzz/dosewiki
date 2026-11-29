import { beforeEach, describe, expect, it, vi } from "vitest";

const backend = vi.hoisted(() => ({
  query: vi.fn(),
  mutation: vi.fn(),
}));

vi.mock("../postgres/runtime/backend", () => ({
  getAuthPostgresClient: () => ({ query: backend.query }),
  getPostgresClient: () => ({ query: backend.query, mutation: backend.mutation }),
}));

vi.mock("../data/serverWriteHealth", () => ({ getServerDataAdminKey: () => "local-test-key" }));

import { notifyCommittedMutation } from "../postgres/runtime/mutationEvents";
import { forgetSessionMemberships, readSessionMembership, SESSION_MEMBERSHIP_TTL_MS } from "./memberships";

const row = (role: string, extra: Record<string, unknown> = {}) => ({ email: "member@example.com", role, ...extra });

describe("readSessionMembership", () => {
  beforeEach(() => {
    forgetSessionMemberships();
    backend.query.mockReset();
  });

  it("shares one read across a burst and rereads once the short window passes", async () => {
    backend.query.mockResolvedValue(row("translator"));
    const now = 1_000_000;
    await readSessionMembership("member@example.com", "t1", now);
    await readSessionMembership("member@example.com", "t1", now + SESSION_MEMBERSHIP_TTL_MS - 1);
    expect(backend.query).toHaveBeenCalledTimes(1);

    backend.query.mockResolvedValue(row("viewer", { bannedAt: "2026-11-29T00:00:00.000Z" }));
    await expect(readSessionMembership("member@example.com", "t1", now + SESSION_MEMBERSHIP_TTL_MS)).resolves.toMatchObject({ bannedAt: "2026-11-29T00:00:00.000Z" });
    expect(backend.query).toHaveBeenCalledTimes(2);
  });

  it("forgets every cached row as soon as this instance commits a membership or invite change", async () => {
    backend.query.mockResolvedValue(row("admin"));
    const now = 2_000_000;
    await readSessionMembership("member@example.com", "t1", now);

    notifyCommittedMutation("translationGlossary:save");
    await readSessionMembership("member@example.com", "t1", now + 1);
    expect(backend.query).toHaveBeenCalledTimes(1);

    for (const name of ["memberships:ban", "memberships:setRole", "inviteCodes:redeem"]) {
      backend.query.mockResolvedValue(row("viewer", { bannedAt: "2026-11-29T00:00:00.000Z" }));
      notifyCommittedMutation(name);
      await expect(readSessionMembership("member@example.com", "t1", now + 2)).resolves.toMatchObject({ role: "viewer" });
    }
    expect(backend.query).toHaveBeenCalledTimes(4);
  });

  it("reads afresh for a token at a different password revision", async () => {
    backend.query.mockResolvedValue(row("editor", { passwordUpdatedAt: "t1" }));
    const now = 3_000_000;
    await readSessionMembership("member@example.com", "t1", now);
    backend.query.mockResolvedValue(row("editor", { passwordUpdatedAt: "t2" }));
    await expect(readSessionMembership("member@example.com", "t2", now + 1)).resolves.toMatchObject({ passwordUpdatedAt: "t2" });
    expect(backend.query).toHaveBeenCalledTimes(2);
  });

  it("never caches a failed read", async () => {
    backend.query.mockRejectedValueOnce(new Error("timeout exceeded when trying to connect"));
    const now = 4_000_000;
    await expect(readSessionMembership("member@example.com", "t1", now)).rejects.toThrow("timeout exceeded");
    backend.query.mockResolvedValue(row("translator"));
    await expect(readSessionMembership("member@example.com", "t1", now + 1)).resolves.toMatchObject({ role: "translator" });
    expect(backend.query).toHaveBeenCalledTimes(2);
  });
});
