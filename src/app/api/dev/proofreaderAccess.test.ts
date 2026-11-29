import { beforeEach, describe, expect, it, vi } from "vitest";
import { roleSessionFor } from "@/test/routeSession";
import { editorPathFloor, getDevRouteDecision } from "@/lib/auth/roles";

vi.setConfig({ testTimeout: 60_000 });
const auth = vi.hoisted(() => ({ requireRoleSession: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth/requireEditorSession", () => auth);
vi.mock("@server/http/nextRateLimit", () => ({ enforceRateLimit: vi.fn(async () => null) }));
vi.mock("@server/postgres/runtime/backend", () => ({ getDataBackend: () => "postgres", getPostgresClient: vi.fn() }));

type Handler = (request: Request, context: { params: Promise<Record<string, string>> }) => Promise<Response>;
type RouteModule = Record<string, Handler | unknown>;

const CONTRIBUTOR_ROUTES: Array<[string, () => Promise<RouteModule>]> = [
  ["/api/dev/contributor-profile", () => import("./contributor-profile/route")],
  ["/api/dev/publication-status", () => import("./publication-status/route")],
  ["/api/dev/replications/contextual", () => import("./replications/contextual/route")],
  ["/api/dev/replications/playlist-candidates", () => import("./replications/playlist-candidates/route")],
  ["/api/dev/replications/playlists", () => import("./replications/playlists/route")],
  ["/api/dev/replications/playlists/sample", () => import("./replications/playlists/[key]/route")],
  ["/api/dev/trip-reports/mine", () => import("./trip-reports/mine/route")],
  ["/api/dev/trip-reports/mine/submissions", () => import("./trip-reports/mine/submissions/route")],
  ["/api/dev/trip-reports/record", () => import("./trip-reports/record/route")],
  ["/api/editor/contributor-profiles", () => import("../editor/contributor-profiles/route")],
  ["/api/editor/index-layouts", () => import("../editor/index-layouts/route")],
];

const METHODS = ["GET", "POST", "PATCH", "PUT", "DELETE"] as const;
const proofreader = roleSessionFor("proofreader", { email: "proofreader@example.com", proofreadLocales: ["zh-Hans"] });

function requestFor(path: string, method: string): Request {
  const init: RequestInit = { method, headers: { origin: "https://dev.dose.wiki", "content-type": "application/json" } };
  if (method !== "GET" && method !== "DELETE") init.body = JSON.stringify({});
  return new Request(`https://dev.dose.wiki${path}`, init);
}

beforeEach(() => {
  vi.clearAllMocks();
  auth.requireRoleSession.mockImplementation(proofreader);
});

describe("a proofreading-only member", () => {
  it.each(CONTRIBUTOR_ROUTES)("is refused by every handler of %s", async (path, load) => {
    const route = await load();
    const handlers = METHODS.filter((method) => typeof route[method] === "function");
    expect(handlers.length).toBeGreaterThan(0);
    for (const method of handlers) {
      const response = await (route[method] as Handler)(requestFor(path, method), { params: Promise.resolve({ key: "sample" }) });
      expect(response.status, `${method} ${path}`).toBe(403);
    }
  });

  it("passes the editor session gate only for the editor shell and the proofreading routes", () => {
    const decide = (pathname: string) => getDevRouteDecision({ pathname, email: "proofreader@example.com", role: "proofreader", floor: editorPathFloor(pathname) }).type;
    expect(decide("/dev")).toBe("allow");
    expect(decide("/dev/proofreading")).toBe("allow");
    expect(decide("/api/dev/translation-suggestions")).toBe("allow");
    expect(decide("/api/dev/translation-credit")).toBe("allow");
    for (const path of ["/api/dev/trip-reports/record", "/api/dev/replications/playlists", "/api/dev/contributor-profile", "/api/editor/index-layouts", "/api/dev/members", "/api/dev/translation-narrative", "/review"]) {
      expect(decide(path), path).toBe("unauthorized");
    }
    expect(getDevRouteDecision({ pathname: "/dev", email: "viewer@example.com", role: "viewer", floor: editorPathFloor("/dev") }).type).toBe("unauthorized");
  });
});
