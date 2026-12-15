import { spawnSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

import { CITABLE_SECTIONS, GATES, GATE_PREREQUISITES } from "./pi-run-schema.mjs";
import { allSectionsTerminal, pathForManifest, runPathRelativeToWorkbench, sectionArtifacts } from "./pi-run-files.mjs";

// A gate run or a section change invalidates every later gate, so finalization needs the whole sequence rerun after any change.
export function clearGatesAfter(manifest, gate) {
  const keep = new Set(GATES.slice(0, GATES.indexOf(gate) + 1));
  manifest.gates = Object.fromEntries(Object.entries(manifest.gates ?? {}).filter(([name]) => keep.has(name)));
}

export function requirePassedPrerequisites(manifest, gate) {
  for (const prerequisite of GATE_PREREQUISITES[gate] ?? []) {
    if (prerequisite === "all_sections_terminal") {
      if (!allSectionsTerminal(manifest)) throw new Error(`Cannot run ${gate} until all six citable sections have terminal statuses`);
      continue;
    }
    if (manifest.gates?.[prerequisite]?.result !== "passed") throw new Error(`Cannot run ${gate} until ${prerequisite} has passed`);
  }
}

export function assertOnlyCheckedSectionArtifacts(manifest, runPath) {
  const expected = new Set(
    CITABLE_SECTIONS
      .filter((section) => manifest.sections?.[section]?.status === "checked")
      .map((section) => manifest.sections[section].artifact),
  );
  const unexpected = sectionArtifacts(runPath).filter((path) => !expected.has(path));
  if (unexpected.length > 0) {
    throw new Error(`Unaccepted section artifacts remain in sections/: ${unexpected.join(", ")}. Archive failed candidates before reconciliation.`);
  }
}

function gateLogPath(runPath, name) {
  const directory = resolve(runPath, "pi-gates");
  mkdirSync(directory, { recursive: true });
  return resolve(directory, `${name}.log`);
}

export function writeGateLog(runPath, name, record) {
  const path = gateLogPath(runPath, name);
  writeFileSync(path, `${JSON.stringify(record, null, 2)}\n`, "utf8");
  return pathForManifest(runPath, path);
}

export function invoke({ workbench, executable, args }) {
  const result = spawnSync(executable, args, { cwd: workbench, encoding: "utf8" });
  const exitCode = typeof result.status === "number" ? result.status : 1;
  return {
    command: [executable, ...args],
    cwd: workbench,
    exitCode,
    stdout: result.stdout ?? "",
    stderr: result.stderr ?? "",
    error: result.error?.message ?? null,
  };
}

export function commandForGate({ gate, workbench, runPath }) {
  const run = runPathRelativeToWorkbench(workbench, runPath);
  const npm = process.platform === "win32" ? "npm.cmd" : "npm";
  if (gate === "preflight") return { executable: npm, args: ["run", "preflight", "--", "--run", run] };
  if (gate === "remap") return { executable: process.execPath, args: ["scripts/remap-section-reference-ids.mjs", "--run", run, "--write"] };
  if (gate === "proactive_scan") return { executable: process.execPath, args: ["scripts/proactive-scan.mjs", "--run", run] };
  if (gate === "article_wide_packet") return { executable: npm, args: ["run", "article-wide:packet", "--", "--run", run] };
  if (gate === "article_wide_sanitize") return { executable: npm, args: ["run", "article-wide:sanitize", "--", "--run", run] };
  if (gate === "article_wide_check") return { executable: npm, args: ["run", "check:worker-output", "--", "--run", run, "--article-wide"] };
  if (gate === "assemble_draft") return { executable: process.execPath, args: ["scripts/assemble-draft.mjs", "--run", run] };
  if (gate === "validate") return { executable: npm, args: ["run", "validate", "--", "--run", run] };
  if (gate === "validate_patches") return { executable: npm, args: ["run", "validate:patches", "--", "--run", run] };
  return null;
}

export function runSectionCheck({ workbench, runPath, section }) {
  const npm = process.platform === "win32" ? "npm.cmd" : "npm";
  return invoke({
    workbench,
    executable: npm,
    args: ["run", "check:worker-output", "--", "--run", runPathRelativeToWorkbench(workbench, runPath), "--section", section],
  });
}
