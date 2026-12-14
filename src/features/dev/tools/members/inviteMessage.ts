import { ROLE_DESCRIPTIONS } from "@/lib/auth/roleDescriptions";
import { getRoleDisplayName, roleMeetsFloor } from "@/lib/auth/roles";
import { formatLocaleNames } from "./membersModel";
import type { InviteCodeSummary } from "./inviteCodeRequests";

type InviteMessageInput = {
  invite: Pick<InviteCodeSummary, "role" | "glossaryLocales" | "proofreadLocales" | "expiresAt" | "maxUses">;
  code: string;
  url: string;
};

export function formatInviteExpiry(iso: string): string {
  return new Date(iso).toLocaleString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZone: "UTC",
    timeZoneName: "short",
  });
}

export function composeInviteMessage({ invite, code, url }: InviteMessageInput): string {
  const role = getRoleDisplayName(invite.role);
  const uses = invite.maxUses === 1 ? "once" : `${invite.maxUses} times`;
  const lines = [
    `You're invited to dose.wiki as ${role}. ${ROLE_DESCRIPTIONS[invite.role].summary}`,
  ];
  if (roleMeetsFloor(invite.role, "translator")) {
    lines.push(`Approved glossary languages: ${formatLocaleNames(invite.glossaryLocales ?? [])}.`);
  }
  if (invite.proofreadLocales?.length) {
    lines.push(`Proofreading languages: ${formatLocaleNames(invite.proofreadLocales)}. You can suggest corrections on any translated page; a translator of the language accepts them before readers see them.`);
  }
  lines.push(
    "",
    `First step: open ${url} and choose a username and password. You are signed in as soon as the account is created.`,
    `If the link does not fill in the code, enter it by hand: ${code}`,
    "",
    `The invite expires on ${formatInviteExpiry(invite.expiresAt)} and works ${uses}.`,
  );
  return lines.join("\n");
}
