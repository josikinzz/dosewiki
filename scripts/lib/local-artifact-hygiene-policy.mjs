const DIRECT_CLEANUP_POLICIES = [".generated", "dist", "dist-inline", "coverage", "public/share"].map((path) => ({
  path,
  reason: "generated output",
}));

const RETIRED_EMPTY_DIRECTORY_POLICIES = ["api/_utils", "api"].map((path) => ({
  path,
  reason: "empty retired directory",
}));

const DS_STORE_POLICY = { path: "**/.DS_Store", reason: "macOS metadata" };

const PROTECTED_LOCAL_ARTIFACT_PATHS = [
  ".next",
  "tmp",
  ".git",
  ".claude",
  ".vercel",
  ".vscode",
  "node_modules",
];

function pathSegments(pathname) {
  return pathname.replaceAll("\\", "/").replace(/^\.\/+/, "").split("/").filter(Boolean);
}

export function isProtectedLocalArtifactPath(pathname) {
  const segments = pathSegments(pathname);
  if (segments[0] === ".postgres" || segments[0]?.startsWith(".next-")) return true;
  return PROTECTED_LOCAL_ARTIFACT_PATHS.some((protectedPath) => segments.includes(protectedPath));
}

export function directCleanupPolicies() {
  return DIRECT_CLEANUP_POLICIES;
}

export function retiredEmptyDirectoryPolicies() {
  return RETIRED_EMPTY_DIRECTORY_POLICIES;
}

export function dsStorePolicy() {
  return DS_STORE_POLICY;
}
