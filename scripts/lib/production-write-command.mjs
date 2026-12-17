import { assertDataWritesNotFrozen } from "../../lib/runtime/dataWriteFreeze.ts";
import { guardTarget, isLoopbackHostname } from "../postgres/targetGuard.ts";
import {
  assertDeploymentConfirmed,
  findRepoRoot,
  getFlagValue,
  hasFlag,
  loadEnvFiles,
  requireAdminIntentToken,
} from "./data-ops-run-context.mjs";
import {
  POSTGRES_FALLBACK_TARGET_ENV_VARS,
  getDataBackend,
  postgresFingerprintFromUrl,
  resolvePostgresTarget,
} from "./data-client.ts";


function readNonEmpty(value) {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function validateOperation(operation) {
  if (!operation || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(operation)) {
    throw new Error(
      "Production write operation must be a lowercase, hyphen-separated identifier.",
    );
  }
  return operation;
}

export function createProductionWriteCommand({
  operation,
  argv = process.argv.slice(2),
  env = process.env,
  startDir = process.cwd(),
  loadsEnvLocal = true,
} = {}) {
  const normalizedOperation = validateOperation(operation);
  const repoRoot = findRepoRoot(startDir);
  if (loadsEnvLocal) {
    loadEnvFiles({ rootDir: repoRoot, env });
  }

  const backend = getDataBackend(env);
  const writeRequested = hasFlag(argv, "--write");
  const explicitDryRun = hasFlag(argv, "--dry-run");
  const base = {
    operation: normalizedOperation,
    backend,
    repoRoot,
    writeRequested,
    dryRun: explicitDryRun || !writeRequested,
    allowRemote: hasFlag(argv, "--allow-remote"),
    confirmationPhrase: readNonEmpty(getFlagValue(argv, "--confirm-write")),
    expectedDeployment: readNonEmpty(getFlagValue(argv, "--expected-deployment")),
  };

  const { url, source } = resolvePostgresTarget({ argv, env, explicitOnly: true });
  return Object.freeze({
    ...base,
    targetUrl: url,
    targetSource: source,
    deploymentFingerprint: postgresFingerprintFromUrl(url),
    compatibilityTargetsPresent: POSTGRES_FALLBACK_TARGET_ENV_VARS.filter((key) => readNonEmpty(env[key])),
  });
}

export function assertProductionWriteAllowed(command) {
  if (!command?.writeRequested) {
    throw new Error(`${command?.operation ?? "Production operation"} requires --write.`);
  }
  if (command.dryRun) {
    throw new Error("--dry-run and --write cannot be combined.");
  }
  if (!command.targetUrl || !command.targetSource) {
    const compatibilityHint = command.compatibilityTargetsPresent?.length
      ? ` Browser/compatibility variables were ignored: ${command.compatibilityTargetsPresent.join(", ")}.`
      : "";
    const required = "TARGET_POSTGRES_URL or --target";
    throw new Error(`Production writes require ${required}.${compatibilityHint}`);
  }
  assertDeploymentConfirmed({
    operation: command.operation,
    operationName: command.operation,
    confirmationPhrase: command.confirmationPhrase,
    expectedDeployment: command.expectedDeployment,
    deploymentFingerprint: command.deploymentFingerprint,
  });
}

// A matched --expected-deployment names the remote host, so it confirms the host on its own.
// --allow-remote and POSTGRES_IMPORT_CONFIRM are optional, but a POSTGRES_IMPORT_CONFIRM naming another host still refuses.
function assertRemoteHostConfirmed(command, env) {
  const hostname = new URL(command.targetUrl).hostname;
  if (isLoopbackHostname(hostname) || env.POSTGRES_IMPORT_CONFIRM === undefined) return;
  guardTarget(command.targetUrl, true, env);
}

export function authorizeProductionWrite(command, { env = process.env } = {}) {
  assertDataWritesNotFrozen(command.operation, env);
  assertProductionWriteAllowed(command);
  assertRemoteHostConfirmed(command, env);
  return command.targetUrl;
}

export async function executeProductionWrite(command, mutation, { env = process.env } = {}) {
  if (command.dryRun && !command.writeRequested) {
    return { status: "dry-run", wrote: false };
  }
  authorizeProductionWrite(command, { env });
  return await mutation();
}

export function requireProductionWriteCredential(intent, { env = process.env } = {}) {
  return requireAdminIntentToken(intent, { env });
}

export function printProductionWriteCommand(command, { logger = console } = {}) {
  logger.log(`Operation: ${command.operation}`);
  logger.log(`Backend: ${command.backend}`);
  logger.log(`Mode: ${command.dryRun ? "dry-run" : "write requested"}`);
  if (command.targetUrl) {
    logger.log(
      `Target deployment: ${command.deploymentFingerprint} (${command.targetSource})`,
    );
  }
}
