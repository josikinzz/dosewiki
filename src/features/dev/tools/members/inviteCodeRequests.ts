import { z } from "zod";
import { MANAGED_ROLES, type ManagedRole } from "@/lib/auth/roles";
import { devFetch } from "@/features/dev/tools/devFetch";

export type InviteCodeRole = ManagedRole;

const timestamp = z.string().refine((value) => Number.isFinite(Date.parse(value)));
const inviteSummary = z.object({
  id: z.string().min(1),
  role: z.enum(MANAGED_ROLES),
  glossaryLocales: z.array(z.string()).optional(),
  proofreadLocales: z.array(z.string()).optional(),
  createdBy: z.string().min(1),
  createdAt: timestamp,
  expiresAt: timestamp,
  maxUses: z.int().positive(),
  redemptions: z.array(z.object({ email: z.string().min(1), at: timestamp })),
  revokedAt: timestamp.optional(),
  note: z.string().optional(),
  status: z.enum(["active", "expired", "exhausted", "revoked"]),
});

export type InviteCodeSummary = z.infer<typeof inviteSummary>;
export type InviteCodeStatus = InviteCodeSummary["status"];

export type MintInviteInput = {
  role: InviteCodeRole;
  glossaryLocales?: string[];
  proofreadLocales?: string[];
  note?: string;
  expiresInDays: number;
  maxUses: number;
};

export type MintedInvite = {
  code: string;
  invite: InviteCodeSummary;
};

const BASE_PATH = "/api/dev/invites";

const invitePage = z.object({
  invites: z.array(inviteSummary),
  continuationCursor: z.string().min(1).nullable(),
});

export type InviteCodePage = z.infer<typeof invitePage>;

export async function fetchInviteCodes(cursor?: string): Promise<InviteCodePage> {
  const url = cursor ? `${BASE_PATH}?cursor=${encodeURIComponent(cursor)}` : BASE_PATH;
  const payload = await requestJson(url, undefined, {
    network: "Network error while loading invite codes.",
    failure: "Unable to load invite codes.",
  });
  const result = invitePage.safeParse(payload);
  if (!result.success) throw new Error("The server returned incomplete invite history.");
  return result.data;
}

export async function mintInviteCode(input: MintInviteInput): Promise<MintedInvite> {
  const payload = await requestJson(
    BASE_PATH,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    },
    {
      network: "Network error while minting the invite code.",
      failure: "Unable to mint an invite code.",
    },
  );
  const invite = inviteSummary.safeParse(payload.invite);
  if (typeof payload.code !== "string" || !payload.code || !invite.success) {
    throw new Error("The invite route returned an unexpected response.");
  }
  return { code: payload.code, invite: invite.data };
}

export async function revokeInviteCode(id: string): Promise<void> {
  await requestJson(
    `${BASE_PATH}/${encodeURIComponent(id)}/revoke`,
    { method: "POST" },
    {
      network: "Network error while revoking the invite code.",
      failure: "Unable to revoke the invite code.",
    },
  );
}

function requestJson(
  url: string,
  init: RequestInit | undefined,
  messages: { network: string; failure: string },
) {
  return devFetch(url, { ...init, messages, emptyBodyOk: true });
}
