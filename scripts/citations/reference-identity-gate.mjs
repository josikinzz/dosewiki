import {
  assertReferenceIdentityVerified,
  referenceIdentifiers,
  verifyReferenceIdentities,
} from "../../lib/citations/referenceIdentityVerification.mjs";

const NO_IDENTIFIER_SIGNATURE = JSON.stringify(["", "", "", ""]);

function normalizeString(value) {
  return typeof value === "string" ? value.trim() : "";
}

function identifierSignature(reference) {
  const { rawDoi, rawPmid, doi, pmid, urlDoi, urlPmid } = referenceIdentifiers(reference);
  return JSON.stringify([doi || rawDoi.toLowerCase(), pmid || rawPmid, urlDoi, urlPmid]);
}

function descriptiveSignature(reference) {
  return JSON.stringify([
    normalizeString(reference?.title),
    normalizeString(reference?.containerTitle),
    normalizeString(reference?.url),
  ]);
}

export function referencesNeedingIdentityCheck(liveReferences = [], storedReferences = []) {
  const liveById = new Map(
    (Array.isArray(liveReferences) ? liveReferences : [])
      .filter((reference) => normalizeString(reference?.id))
      .map((reference) => [normalizeString(reference.id), reference]),
  );
  return (Array.isArray(storedReferences) ? storedReferences : []).filter((reference) => {
    const signature = identifierSignature(reference);
    if (signature === NO_IDENTIFIER_SIGNATURE) return false;
    const live = liveById.get(normalizeString(reference?.id));
    return !live
      || identifierSignature(live) !== signature
      || descriptiveSignature(live) !== descriptiveSignature(reference);
  });
}

async function runIdentityChecks(references, { verifyIdentity, verifyOptions }) {
  if (typeof verifyIdentity !== "function") return verifyReferenceIdentities(references, verifyOptions);
  const results = [];
  for (const reference of references) {
    results.push({ reference, result: await verifyIdentity(reference, verifyOptions) });
  }
  return results;
}

export async function assertChangedReferenceIdentities({
  liveReferences = [],
  storedReferences = [],
  verifyIdentity = null,
  verifyOptions = {},
}) {
  const references = referencesNeedingIdentityCheck(liveReferences, storedReferences);
  const verified = [];
  const failures = [];
  for (const { reference, result } of await runIdentityChecks(references, { verifyIdentity, verifyOptions })) {
    try {
      assertReferenceIdentityVerified(reference, result);
    } catch (error) {
      failures.push(error.message);
      continue;
    }
    verified.push({ reference, result });
  }
  if (failures.length > 0) {
    throw new Error(`Reference identity gate refused ${failures.length} reference(s). ${failures.join(" ")}`);
  }
  return verified;
}
