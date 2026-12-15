#!/usr/bin/env node

import {
  ARTIFACT_LINEAGE_MANIFEST_PATH,
  collectArtifactLineageVerification,
  collectArtifactLineageWarnings,
} from "../lib/data-artifact-lineage.mjs";

const args = new Set(process.argv.slice(2));
const checkSidecars = args.has("--check-sidecars");
if (args.has("--help")) {
  console.log("Usage: node scripts/data/verifyGeneratedDataProvenance.mjs [--check-sidecars]");
  console.log("Checks manifest entries and that tracked generated outputs have one. Fails on errors; warnings are informational. --check-sidecars also compares recorded local artifact digests, not source freshness.");
  process.exit(0);
}
const rootDir = process.cwd();

const { errors, warnings } = collectArtifactLineageVerification({ rootDir });
if (checkSidecars) warnings.push(...collectArtifactLineageWarnings({ rootDir }));

console.log(`Generated data provenance report: ${ARTIFACT_LINEAGE_MANIFEST_PATH}`);
console.log(`Scope: manifest entries and generated-output coverage${checkSidecars ? ", plus local sidecar digests" : "; sidecar digests not checked (use --check-sidecars)"}. Source freshness is not verified.`);

if (errors.length > 0) {
  console.log(`\n${errors.length} manifest error(s):`);
  for (const error of errors) {
    console.log(`- ${error}`);
  }
}

if (warnings.length > 0) {
  console.log(`\n${warnings.length} informational warning(s):`);
  for (const warning of warnings) {
    console.log(`- ${warning}`);
  }
}

if (errors.length + warnings.length === 0) {
  console.log("No provenance issues found.");
}

if (errors.length > 0) {
  process.exitCode = 1;
}
