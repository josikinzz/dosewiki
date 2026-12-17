import { describe, expect, it } from "vitest";
import { roleMeetsFloor } from "@/lib/auth/roles";
import { DEV_TAB_REGISTRY, firstUsableTab, resolveDevRoute, type DevToolGroup } from "./devTabRegistry";

const tabsIn = (group: DevToolGroup) => DEV_TAB_REGISTRY.filter((tab) => tab.group === group).map((tab) => tab.id);

describe("moderator-first /dev navigation", () => {
  it("puts daily editorial work in its own group, in working order", () => {
    expect(tabsIn("entry")).toEqual(["home", "inbox"]);
    expect(tabsIn("editorial")).toEqual(["articles", "review", "queue", "article-feedback", "citation-review"]);
  });

  it("keeps community content apart from site operations", () => {
    expect(tabsIn("community")).toEqual([
      "trip-report-submissions", "replications", "writing", "contributors", "playlists", "my-reports", "tag-editor", "molecule-editor",
    ]);
    expect(tabsIn("operations")).toEqual(["glossary", "proofreading", "copy-studio", "index-layout", "banners", "people"]);
  });

  it("keeps every role floor where it was", () => {
    expect(Object.fromEntries(DEV_TAB_REGISTRY.map((tab) => [tab.id, tab.role]))).toEqual({
      home: "contributor",
      inbox: "admin",
      articles: "editor",
      review: "editor",
      queue: "editor",
      "article-feedback": "admin",
      "citation-review": "admin",
      "trip-report-submissions": "admin",
      replications: "admin",
      writing: "editor",
      contributors: "contributor",
      playlists: "contributor",
      "my-reports": "contributor",
      "tag-editor": "editor",
      "molecule-editor": "admin",
      glossary: "translator",
      proofreading: "proofreader",
      "copy-studio": "editor",
      "index-layout": "editor",
      banners: "admin",
      people: "admin",
      "change-log": "editor",
    });
  });

  it("gives an editor a focused editorial group without admin-only tools", () => {
    const editorial = DEV_TAB_REGISTRY.filter((tab) => tab.group === "editorial" && roleMeetsFloor("editor", tab.role));
    expect(editorial.map((tab) => tab.id)).toEqual(["articles", "review", "queue"]);
    expect(DEV_TAB_REGISTRY.filter((tab) => tab.group === "operations" && roleMeetsFloor("editor", tab.role)).map((tab) => tab.id))
      .toEqual(["proofreading", "copy-studio", "index-layout"]);
  });

  it("lands each role on the same first tool as before", () => {
    expect(firstUsableTab("admin")).toBe("inbox");
    expect(firstUsableTab("editor")).toBe("articles");
    expect(firstUsableTab("translator")).toBe("glossary");
    expect(firstUsableTab("proofreader")).toBe("proofreading");
    expect(firstUsableTab("contributor")).toBe("contributors");
  });

  it("still resolves every alias to its tab", () => {
    for (const tab of DEV_TAB_REGISTRY) {
      for (const alias of tab.aliases) expect(resolveDevRoute(alias, undefined).tab).toBe(tab.id);
    }
    expect(resolveDevRoute("proposals", undefined).tab).toBe("queue");
    expect(resolveDevRoute("feedback", undefined).tab).toBe("article-feedback");
  });
});
