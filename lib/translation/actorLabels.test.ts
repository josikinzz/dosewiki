import { beforeEach, describe, expect, it, vi } from "vitest";

const sql = vi.hoisted(() => vi.fn());
vi.mock("@server/postgres/runtime/backend", () => ({ getPostgresClient: () => ({ sql }) }));

import { actorLabeler, labelLock, memberLabel, withActorLabels } from "./actorLabels";

const members = [
  { email: "credited@example.com", id: "m1", role: "translator", display_name: "Lin", locales: ["zh-Hans"] },
  { email: "other-locale@example.com", id: "m2", role: "translator", display_name: "Mira", locales: ["ru"] },
  { email: "admin@example.com", id: "m3", role: "admin", display_name: null, locales: null },
];

beforeEach(() => {
  sql.mockReset();
  sql.mockResolvedValue(members);
});

describe("history actors on translator screens", () => {
  it("shows admins the stored email", async () => {
    const label = await actorLabeler("zh-Hans", { role: "admin", email: "admin@example.com" }, ["credited@example.com"]);
    expect(label("credited@example.com")).toBe("credited@example.com");
    expect(sql).not.toHaveBeenCalled();
  });

  it("never shows a translator another member's email", async () => {
    const entries = [{ actor: "credited@example.com" }, { actor: "other-locale@example.com" }, { actor: "admin@example.com" }, { actor: "gone@example.com" }, { actor: "translator@example.com" }];
    const labeled = await withActorLabels("zh-Hans", { role: "translator", email: "translator@example.com" }, entries);
    const shown = labeled.map((entry) => entry.actor);
    expect(shown[0]).toBe("Lin");
    expect(shown[1]).toMatch(/^Translator [0-9a-f]{4}$/);
    expect(shown[2]).toMatch(/^Admin [0-9a-f]{4}$/);
    expect(shown[3]).toBe("Former member");
    expect(shown[4]).toBe("You");
    expect(shown.join(" ")).not.toContain("@");
  });

  it("labels the locker of a page", async () => {
    const lock = await labelLock("zh-Hans", { role: "proofreader", email: "p@example.com" }, { lockedBy: "admin@example.com" });
    expect(lock.lockedBy).not.toContain("@");
  });

  it("uses a credit name only for the languages its owner chose", () => {
    expect(memberLabel(members[1], "zh-Hans")).toMatch(/^Translator /);
    expect(memberLabel(members[1], "ru")).toBe("Mira");
  });
});
