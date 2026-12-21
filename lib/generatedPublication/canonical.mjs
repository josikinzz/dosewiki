const own = (value, key) => Object.prototype.hasOwnProperty.call(value, key);

function assertSupportedNumber(value) {
  if (!Number.isFinite(value)) {
    throw new TypeError("Canonical serialization rejects non-finite numbers.");
  }
}

export function canonicalSerialize(value) {
  if (value === null) return "null";

  switch (typeof value) {
    case "string":
      return JSON.stringify(value);
    case "boolean":
      return value ? "true" : "false";
    case "number":
      assertSupportedNumber(value);
      return Object.is(value, -0) ? "0" : JSON.stringify(value);
    case "undefined":
      throw new TypeError("Canonical serialization rejects undefined values.");
    case "object": {
      if (Array.isArray(value)) {
        return `[${value.map(canonicalSerialize).join(",")}]`;
      }
      const prototype = Object.getPrototypeOf(value);
      if (prototype !== Object.prototype && prototype !== null) {
        throw new TypeError("Canonical serialization supports only plain objects and arrays.");
      }
      return `{${Object.keys(value)
        .sort()
        .map((key) => `${JSON.stringify(key)}:${canonicalSerialize(value[key])}`)
        .join(",")}}`;
    }
    default:
      throw new TypeError(`Canonical serialization rejects ${typeof value} values.`);
  }
}

const nativeCrypto = (() => {
  try {
    const getBuiltin = globalThis.process?.getBuiltinModule;
    if (typeof getBuiltin === "function") {
      const mod = getBuiltin("node:crypto");
      if (typeof mod?.createHash === "function") return mod;
    }
  } catch {
    // Fall back to pure-JS SHA-256 in browsers and restricted runtimes.
  }
  return null;
})();

const utf8Encoder = typeof TextEncoder === "function" ? new TextEncoder() : null;

function utf8Bytes(value) {
  if (utf8Encoder) return utf8Encoder.encode(value);
  const bytes = [];
  for (const character of value) {
    const codePoint = character.codePointAt(0);
    if (codePoint <= 0x7f) {
      bytes.push(codePoint);
    } else if (codePoint <= 0x7ff) {
      bytes.push(0xc0 | (codePoint >>> 6), 0x80 | (codePoint & 0x3f));
    } else if (codePoint <= 0xffff) {
      bytes.push(
        0xe0 | (codePoint >>> 12),
        0x80 | ((codePoint >>> 6) & 0x3f),
        0x80 | (codePoint & 0x3f),
      );
    } else {
      bytes.push(
        0xf0 | (codePoint >>> 18),
        0x80 | ((codePoint >>> 12) & 0x3f),
        0x80 | ((codePoint >>> 6) & 0x3f),
        0x80 | (codePoint & 0x3f),
      );
    }
  }
  return Uint8Array.from(bytes);
}

function rotateRight(value, count) {
  return (value >>> count) | (value << (32 - count));
}

const SHA256_CONSTANTS = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1,
  0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3,
  0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786,
  0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147,
  0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13,
  0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b,
  0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a,
  0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208,
  0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

export function sha256Text(value) {
  if (nativeCrypto) {
    return nativeCrypto.createHash("sha256").update(value, "utf8").digest("hex");
  }

  const input = utf8Bytes(value);
  const length = input.length;
  const paddedLength = (((length + 9 + 63) >>> 6) << 6);
  const bytes = new Uint8Array(paddedLength);
  bytes.set(input);
  bytes[length] = 0x80;

  const bitLength = length * 8;
  const bitLengthHigh = Math.floor(bitLength / 0x100000000);
  const bitLengthLow = bitLength >>> 0;
  bytes[paddedLength - 8] = (bitLengthHigh >>> 24) & 0xff;
  bytes[paddedLength - 7] = (bitLengthHigh >>> 16) & 0xff;
  bytes[paddedLength - 6] = (bitLengthHigh >>> 8) & 0xff;
  bytes[paddedLength - 5] = bitLengthHigh & 0xff;
  bytes[paddedLength - 4] = (bitLengthLow >>> 24) & 0xff;
  bytes[paddedLength - 3] = (bitLengthLow >>> 16) & 0xff;
  bytes[paddedLength - 2] = (bitLengthLow >>> 8) & 0xff;
  bytes[paddedLength - 1] = bitLengthLow & 0xff;

  const hash = new Uint32Array([
    0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a,
    0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
  ]);
  const words = new Uint32Array(64);

  for (let offset = 0; offset < paddedLength; offset += 64) {
    for (let index = 0; index < 16; index += 1) {
      const start = offset + index * 4;
      words[index] = (
        (bytes[start] << 24) |
        (bytes[start + 1] << 16) |
        (bytes[start + 2] << 8) |
        bytes[start + 3]
      ) >>> 0;
    }
    for (let index = 16; index < 64; index += 1) {
      const previous15 = words[index - 15];
      const previous2 = words[index - 2];
      const sigma0 = rotateRight(previous15, 7) ^ rotateRight(previous15, 18) ^ (previous15 >>> 3);
      const sigma1 = rotateRight(previous2, 17) ^ rotateRight(previous2, 19) ^ (previous2 >>> 10);
      words[index] = (words[index - 16] + sigma0 + words[index - 7] + sigma1) >>> 0;
    }

    let a = hash[0];
    let b = hash[1];
    let c = hash[2];
    let d = hash[3];
    let e = hash[4];
    let f = hash[5];
    let g = hash[6];
    let h = hash[7];
    for (let index = 0; index < 64; index += 1) {
      const sum1 = rotateRight(e, 6) ^ rotateRight(e, 11) ^ rotateRight(e, 25);
      const choice = (e & f) ^ (~e & g);
      const temporary1 = (h + sum1 + choice + SHA256_CONSTANTS[index] + words[index]) >>> 0;
      const sum0 = rotateRight(a, 2) ^ rotateRight(a, 13) ^ rotateRight(a, 22);
      const majority = (a & b) ^ (a & c) ^ (b & c);
      const temporary2 = (sum0 + majority) >>> 0;
      h = g;
      g = f;
      f = e;
      e = (d + temporary1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temporary1 + temporary2) >>> 0;
    }

    hash[0] = (hash[0] + a) >>> 0;
    hash[1] = (hash[1] + b) >>> 0;
    hash[2] = (hash[2] + c) >>> 0;
    hash[3] = (hash[3] + d) >>> 0;
    hash[4] = (hash[4] + e) >>> 0;
    hash[5] = (hash[5] + f) >>> 0;
    hash[6] = (hash[6] + g) >>> 0;
    hash[7] = (hash[7] + h) >>> 0;
  }

  let hex = "";
  for (let index = 0; index < 8; index += 1) {
    hex += hash[index].toString(16).padStart(8, "0");
  }
  return hex;
}

export function canonicalHash(value) {
  return sha256Text(canonicalSerialize(value));
}

export function presenceAwareValue(object, key) {
  return own(object, key)
    ? { present: true, value: object[key] }
    : { present: false };
}

export function hashPresenceAwareField(object, key) {
  return canonicalHash(presenceAwareValue(object, key));
}

export function computeSectionCasHash(profile, fieldNames, article) {
  const fields = Object.fromEntries(
    fieldNames.map((field) => [field, presenceAwareValue(article, field)]),
  );
  return sha256Text(`section-cas-v1\n${canonicalSerialize({ profile, fields })}`);
}

export const REVIEWED_ARTIFACT_DIGEST_VERSION = "reviewed-section-artifact-v1";

function reviewedPublicationArtifactPayload(proposal) {
  return {
    slug: proposal.slug,
    profile: proposal.profile,
    hashVersion: proposal.hashVersion,
    baseArticle: proposal.baseArticle,
    proposedArticle: proposal.proposedArticle,
    approvedPaths: proposal.approvedPaths,
    expectedOwnedHash: proposal.expectedOwnedHash,
    proposedOwnedHash: proposal.proposedOwnedHash,
    manifestDigest: proposal.manifestDigest,
    rawResponseHash: proposal.rawResponseHash,
    targetDeploymentFingerprint: proposal.targetDeploymentFingerprint,
    ...(proposal.sourceArtifactKind ? { sourceArtifactKind: proposal.sourceArtifactKind } : {}),
    ...(proposal.correctionAudit ? { correctionAudit: proposal.correctionAudit } : {}),
    ...(proposal.regenerationAudit !== undefined ? { regenerationAudit: proposal.regenerationAudit } : {}),
    ...(proposal.collaborationAudit !== undefined ? { collaborationAudit: proposal.collaborationAudit } : {}),
    ...(proposal.markerChanges ? { markerChanges: proposal.markerChanges } : {}),
    ...(proposal.claimEvidence ? { claimEvidence: proposal.claimEvidence } : {}),
  };
}

export function computeReviewedArtifactDigest(proposal) {
  return sha256Text(
    `${REVIEWED_ARTIFACT_DIGEST_VERSION}\n${canonicalSerialize(reviewedPublicationArtifactPayload(proposal))}`,
  );
}
