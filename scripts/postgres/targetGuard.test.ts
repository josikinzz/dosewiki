import { describe, expect, it } from "vitest";
import { guardReadTarget, guardTarget, resolveLocalRehearsalTarget, resolveTarget } from "./targetGuard";

const LOCAL = "postgres://localhost:5432/dosewiki";
const REMOTE = "postgres://db.example.test:5432/dosewiki";

describe("resolveTarget", () => {
  it("refuses the app connection variables and names the missing explicit target", () => {
    const env = { POSTGRES_DIRECT_URL: REMOTE, POSTGRES_POOLED_URL: REMOTE };
    expect(() => resolveTarget([], env)).toThrow(/--target.*TARGET_POSTGRES_URL/);
  });

  it("has no localhost default", () => {
    expect(() => resolveTarget([], {})).toThrow(/Postgres target is required/);
  });

  it("accepts --target in both spellings before TARGET_POSTGRES_URL", () => {
    const env = { TARGET_POSTGRES_URL: REMOTE };
    expect(resolveTarget(["--target", LOCAL], env)).toBe(LOCAL);
    expect(resolveTarget([`--target=${LOCAL}`], env)).toBe(LOCAL);
    expect(resolveTarget([], env)).toBe(REMOTE);
  });

  it("refuses a set but blank TARGET_POSTGRES_URL, as the data client does", () => {
    expect(() => resolveTarget([], { TARGET_POSTGRES_URL: "  ", POSTGRES_POOLED_URL: LOCAL })).toThrow(/TARGET_POSTGRES_URL is set but empty/);
  });

  it("refuses a --target flag without a value", () => {
    expect(() => resolveTarget(["--target"], { TARGET_POSTGRES_URL: LOCAL })).toThrow(/--target requires/);
    expect(() => resolveTarget(["--target", "--allow-remote"], {})).toThrow(/--target requires/);
  });
});

describe("guardTarget", () => {
  it.each([
    "postgres://localhost:5432/x",
    "postgres://127.0.0.1:5432/x",
    "postgres://[::1]:5432/x",
  ])("treats %s as local", (target) => {
    expect(() => guardTarget(target, false, {})).not.toThrow();
  });

  it("refuses a remote host without --allow-remote and the matching confirmation", () => {
    expect(() => guardTarget(REMOTE, false, {})).toThrow(/Refusing non-local target db\.example\.test/);
    expect(() => guardTarget(REMOTE, true, { POSTGRES_IMPORT_CONFIRM: "other.example.test" })).toThrow(/POSTGRES_IMPORT_CONFIRM must equal/);
    expect(() => guardTarget(REMOTE, true, { POSTGRES_IMPORT_CONFIRM: "db.example.test" })).not.toThrow();
  });
});

describe("guardReadTarget", () => {
  it("requires an explicit target", () => {
    expect(() => guardReadTarget([], { POSTGRES_POOLED_URL: REMOTE })).toThrow(/Postgres target is required/);
  });

  it("admits a remote read without host confirmation and freezes writes", () => {
    const env: Record<string, string | undefined> = { DATA_WRITES_FROZEN: "0" };
    expect(guardReadTarget(["--target", REMOTE], env)).toBe(REMOTE);
    expect(env.DATA_WRITES_FROZEN).toBe("1");
  });
});

describe("resolveLocalRehearsalTarget", () => {
  it("refuses a remote host even with --allow-remote and the matching host confirmation", () => {
    const argv = ["--target", REMOTE, "--allow-remote"];
    expect(() => resolveLocalRehearsalTarget(argv, { POSTGRES_IMPORT_CONFIRM: "db.example.test" })).toThrow(/loopback Postgres; refusing db\.example\.test/);
  });

  it("refuses a caller that arrived frozen instead of clearing its freeze", () => {
    const env = { TARGET_POSTGRES_URL: LOCAL, DATA_WRITES_FROZEN: "1" };
    expect(() => resolveLocalRehearsalTarget([], env)).toThrow(/DATA_WRITES_FROZEN/);
    expect(env.DATA_WRITES_FROZEN).toBe("1");
  });

  it("admits an unfrozen loopback target", () => {
    expect(resolveLocalRehearsalTarget(["--target", "postgres://[::1]:5432/x"], { DATA_WRITES_FROZEN: "0" })).toBe("postgres://[::1]:5432/x");
  });
});
