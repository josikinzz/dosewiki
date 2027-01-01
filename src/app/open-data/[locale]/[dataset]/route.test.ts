import { afterEach, expect, it, vi } from "vitest";
import { OPEN_DATA_TRANSLATED_LOCALES } from "@server/open-data/localizedDatasets";
import { GET, HEAD } from "./route";
import { uncompressedOpenDataResponse } from "../../shared";

const read = vi.hoisted(() => vi.fn(async () => [{ slug: "example", title: "中文" }]));
vi.mock("@server/data/publicData", () => ({ getPublicFullSubstanceDocuments: read }));
vi.mock("@server/translation/liveTranslation", () => ({
  localizeRecords: async (records: unknown[]) => ({ records, reviews: new Map() }),
}));
vi.mock("@server/translation/publicGlossaryData", () => ({}));

const params = (locale: string, dataset = "SubstanceIndex.json") => ({ params: Promise.resolve({ locale, dataset }) });
const request = new Request("https://dose.wiki/open-data/hi/SubstanceIndex.json", { headers: { "Accept-Encoding": "gzip" } });

afterEach(() => {
  vi.unstubAllGlobals();
  read.mockClear();
});

it("validates HEAD without reading the corpus", async () => {
  const head = new Request(request, { method: "HEAD" });
  expect((await HEAD(head, params("en"))).status).toBe(404);
  expect((await HEAD(head, params("hi", "Glossary.json"))).status).toBe(404);
  const response = await HEAD(head, params("hi"));
  expect(response.status).toBe(200);
  expect(response.body).toBeNull();
  expect(response.headers.has("Content-Encoding")).toBe(false);
  expect(response.headers.get("Content-Disposition")).toContain("SubstanceIndex.hi.json");
  expect(read).not.toHaveBeenCalled();
});

it("streams all fourteen translated archives with mirror URLs and decoded byte counts", async () => {
  const codes = ["zh-Hans", "hi", "es", "ar", "fr", "pt", "ru", "fa", "de", "ja", "ko", "pl", "nl", "cs"];
  expect(OPEN_DATA_TRANSLATED_LOCALES.map(({ code }) => code).sort()).toEqual(codes.sort());
  const hosts: Record<string, string> = { "zh-Hans": "zh", ru: "ru", fa: "fa" };
  for (const code of codes) {
    const response = await GET(request, params(code));
    expect(response.headers.has("Content-Encoding")).toBe(false);
    const bytes = Buffer.from(await response.arrayBuffer());
    expect(response.headers.get("X-Open-Data-Bytes")).toBe(String(bytes.length));
    const origin = hosts[code] ? `https://${hosts[code]}.dose.wiki` : `https://dose.wiki/read/${code}`;
    expect(JSON.parse(bytes.toString()).items[0].translation.url).toBe(origin + "/example");
    const repeat = await GET(new Request(request.url), params(code));
    expect(repeat.headers.has("Content-Encoding")).toBe(false);
    expect(Buffer.from(await repeat.arrayBuffer()).equals(bytes)).toBe(true);
  }
  expect(read).toHaveBeenCalledTimes(14);
});

it("forwards decoded JSON and metadata without gzip framing", async () => {
  const upstream = vi.fn(async () => new Response("中文", { headers: { "X-Open-Data-Bytes": "6", "Content-Encoding": "gzip" } }));
  vi.stubGlobal("fetch", upstream);
  const response = await uncompressedOpenDataResponse(new Request(request.url), ["hi", "SubstanceIndex.json"]);
  expect(response.headers.has("Content-Encoding")).toBe(false);
  expect(response.headers.get("X-Open-Data-Bytes")).toBe("6");
  expect(await response.text()).toBe("中文");
  expect(upstream).toHaveBeenCalledWith(new URL(request.url), expect.objectContaining({ headers: { "Accept-Encoding": "gzip" } }));
});
