import { z } from "zod";
import translationLocaleNames from "@/i18n/translationLocaleNames.json";
import { approvedGlossaryLocales, approvedProofreadLocales, getRoleDisplayName, resolveSessionRole, roleMeetsFloor, type AppRole } from "@/lib/auth/roles";
import type { MemberPermissionChange } from "./MemberPermissionFields";
import { devFetch } from "@/features/dev/tools/devFetch";

const LOCALE_NAMES: Record<string, string> = translationLocaleNames;

export function formatLocaleNames(codes: readonly string[], empty = "none"): string {
  return codes.length === 0 ? empty : codes.map((code) => LOCALE_NAMES[code] ?? code).join(", ");
}

const memberRow = z.object({
  email: z.string().trim().min(1),
  username: z.string().optional(),
  name: z.string().optional(),
  role: z.custom<AppRole>((role) => resolveSessionRole({ role }) !== null),
  glossaryLocales: z.array(z.string()).optional(),
  proofreadLocales: z.array(z.string()).optional(),
  lastSeenAt: z.string().optional(),
  bannedAt: z.string().optional(),
  invitedBy: z.string().optional(),
});

export const rosterSchema = z.object({
  self: z.string().trim().min(1),
  members: z.array(memberRow),
});

export type MemberRow = z.infer<typeof memberRow>;
export type MemberRoster = z.infer<typeof rosterSchema>;

export type MemberRowLock = "admin" | "self" | null;

export function memberRowLock(row: MemberRow, self: string): MemberRowLock {
  if (row.role === "admin") {
    return "admin";
  }
  return row.email === self.trim().toLowerCase() ? "self" : null;
}

const ROLE_RANK: Record<AppRole, number> = { admin: 0, editor_translator: 1, editor: 2, translator: 3, contributor: 4, proofreader: 5, viewer: 6 };

export function sortRoster(rows: readonly MemberRow[]): MemberRow[] {
  return [...rows].sort(
    (a, b) =>
      ROLE_RANK[a.role] - ROLE_RANK[b.role] ||
      (a.username ?? a.email).localeCompare(b.username ?? b.email),
  );
}

export function formatSeen(iso: string | undefined): string {
  if (!iso) {
    return "Never";
  }
  const time = Date.parse(iso);
  if (Number.isNaN(time)) {
    return "Unknown";
  }
  return new Date(time).toISOString().slice(0, 10);
}

export function describePermissions(role: AppRole, glossaryLocales: readonly string[], proofreadLocales: readonly string[] = []): string {
  const name = getRoleDisplayName(role);
  const base = roleMeetsFloor(role, "translator") && role !== "admin" ? `${name} (${formatLocaleNames(glossaryLocales, "no languages")})` : name;
  if (role === "proofreader") return `${name} (${formatLocaleNames(proofreadLocales, "no languages")})`;
  return proofreadLocales.length ? `${base}, proofreader (${formatLocaleNames(proofreadLocales)})` : base;
}

export function describeMemberPermissions(row: MemberRow): string {
  return describePermissions(row.role, approvedGlossaryLocales(row), approvedProofreadLocales(row));
}

export function describePermissionChange(row: MemberRow, change: MemberPermissionChange): string {
  return `From ${describeMemberPermissions(row)} to ${describePermissions(change.role, change.glossaryLocales, change.proofreadLocales)}, once you confirm.`;
}

const BASE_PATH = "/api/dev/members";

export async function fetchRoster(): Promise<MemberRoster> {
  const payload = await requestJson(BASE_PATH, undefined, {
    network: "Network error while loading members.",
    failure: "Unable to load members.",
  });
  const result = rosterSchema.safeParse(payload);
  if (!result.success) throw new Error("The server returned an incomplete member list.");
  return result.data;
}

export async function setMemberRole(email: string, change: MemberPermissionChange): Promise<void> {
  await postJson("role", { email, ...change }, "Unable to change that member's permissions.");
}

export async function fetchMemberCreditName(email: string): Promise<string | null> {
  const payload = await requestJson(`${BASE_PATH}/translation-credit?${new URLSearchParams({ email })}`, undefined, {
    network: "Network error while loading the credit name.",
    failure: "Unable to load the credit name.",
  });
  if (payload.displayName !== null && typeof payload.displayName !== "string") {
    throw new Error("The server returned an incomplete translation credit.");
  }
  return payload.displayName;
}

export async function clearMemberCreditName(email: string): Promise<void> {
  await postJson("translation-credit", { email }, "Unable to clear that member's credit name.");
}

export async function banMember(email: string): Promise<void> {
  await postJson("ban", { email }, "Unable to ban that member.");
}

export async function unbanMember(email: string): Promise<void> {
  await postJson("unban", { email }, "Unable to unban that member.");
}

export async function issueMemberReset(email: string): Promise<string> {
  const payload = await postJson("reset", { email }, "Unable to issue a password reset.");
  if (typeof payload.resetPath !== "string") {
    throw new Error("The reset route returned no link.");
  }
  return payload.resetPath;
}

async function postJson(
  action: string,
  body: Record<string, unknown>,
  failure: string,
): Promise<Record<string, unknown>> {
  return requestJson(
    `${BASE_PATH}/${action}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    },
    { network: "Network error while updating the member.", failure },
  );
}

function requestJson(
  url: string,
  init: RequestInit | undefined,
  messages: { network: string; failure: string },
) {
  return devFetch(url, { ...init, messages, emptyBodyOk: true });
}
