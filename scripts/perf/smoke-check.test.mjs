import assert from "node:assert/strict";
import test from "node:test";
import { evaluateRoute, parseArgs } from "./smoke-check.mjs";

const clean = {
  consoleErrors: [],
  mountPrefetches: [],
  unresolvedIcons: [],
  domNodes: 300,
  svgElements: 20,
  fcpMs: 400,
  lcpMs: 900,
  tbtMs: 0,
  styleRecalcMs: 12,
};

test("arguments need a base URL and a sane CPU factor", () => {
  assert.deepEqual(parseArgs(["--", "--base-url=https://dose.wiki/", "--routes=/,/lsd", "--cpu=4"]), {
    baseUrl: "https://dose.wiki",
    routes: ["/", "/lsd"],
    cpu: 4,
    json: false,
  });
  assert.throws(() => parseArgs([]), /--base-url/);
  assert.throws(() => parseArgs(["--base-url=x", "--cpu=0"]), /--cpu/);
  assert.throws(() => parseArgs(["--base-url=x", "--eager"]), /Unknown option/);
});

test("a clean route under budget passes", () => {
  const { failures, overruns } = evaluateRoute("/", clean, { domNodes: 450, lcpMs: 2500 });
  assert.deepEqual([failures, overruns], [[], []]);
});

test("console errors, mount prefetches and unresolved icons always fail; metrics only overrun", () => {
  const { failures, overruns } = evaluateRoute(
    "/glossary",
    {
      ...clean,
      consoleErrors: ["Minified React error #418"],
      mountPrefetches: ["/lsd?_rsc=abc"],
      unresolvedIcons: ["#dw-icon-dose-ruler"],
      domNodes: 12519,
      svgElements: 707,
    },
    { domNodes: 9000, svgElements: 60 },
  );
  assert.deepEqual(failures, [
    "/glossary: console error: Minified React error #418",
    "/glossary: prefetched /lsd?_rsc=abc before any interaction",
    '/glossary: <use href="#dw-icon-dose-ruler"> resolves to nothing',
  ]);
  assert.deepEqual(overruns, ["/glossary: domNodes 12519 over 9000", "/glossary: svgElements 707 over 60"]);
});
