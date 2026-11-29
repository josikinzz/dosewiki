"use client";

import { useCallback, useState, type ReactNode } from "react";

import { Icon } from "@/components/common/Icon";
import { Button } from "@/components/ui/button";
import { Notice, useConfirm, type NoticeMessage } from "@/features/dev/components";
import { useWriteFreeze } from "@/features/dev/components/writeFreeze";
import { getRoleDisplayName } from "@/lib/auth/roles";
import type { MemberPermissionChange } from "./MemberPermissionFields";
import {
  banMember,
  describeMemberPermissions,
  formatLocaleNames,
  issueMemberReset,
  setMemberRole,
  unbanMember,
  type MemberRow,
} from "./membersModel";

type ResetLink = { email: string; label: string; href: string; copied: boolean; confirmingDismiss: boolean };

type MemberNotice = NoticeMessage & { email: string | null };

const FROZEN_MEMBER_WRITE = "Writes are paused, so that was not saved.";

export type MemberPendingKind = "role" | "ban" | "unban" | "reset";

export type MemberPendingAction = { email: string; kind: MemberPendingKind };

export const MEMBER_PENDING_LABEL: Record<MemberPendingKind, string> = {
  role: "Changing role",
  ban: "Banning",
  unban: "Unbanning",
  reset: "Issuing reset link",
};

export function useMemberActions(reload: () => Promise<void>) {
  const [pending, setPending] = useState<MemberPendingAction | null>(null);
  const [notice, setMemberNotice] = useState<MemberNotice | null>(null);
  const { frozen } = useWriteFreeze();
  const setNotice = useCallback((next: NoticeMessage | null) => setMemberNotice(next ? { ...next, email: null } : null), []);
  const [resetLink, setResetLink] = useState<ResetLink | null>(null);
  const { confirm, dialog } = useConfirm();

  const run = useCallback(
    async (email: string, kind: MemberPendingKind, action: () => Promise<void>, success: string, refresh = true) => {
      setPending({ email, kind });
      setMemberNotice(null);
      try {
        await action();
        if (refresh) await reload();
        if (success) setMemberNotice({ email, tone: "success", message: success });
      } catch (error) {
        const message = error instanceof Error ? error.message : "The change did not go through.";
        setMemberNotice({ email, tone: "danger", message: frozen || /frozen|writes are paused/i.test(message) ? FROZEN_MEMBER_WRITE : message });
      } finally {
        setPending(null);
      }
    },
    [frozen, reload],
  );

  const changeRole = (row: MemberRow, change: MemberPermissionChange) => {
    const label = row.username ?? row.email;
    confirm({
      title: `Change permissions for ${label}?`,
      description: `${label} goes from ${describeMemberPermissions(row)} to ${getRoleDisplayName(change.role)}. Approved glossary languages: ${formatLocaleNames(change.glossaryLocales)}. Proofreading languages: ${formatLocaleNames(change.proofreadLocales)}. These permissions replace the current grant on their next request.`,
      confirmLabel: "Save permissions",
      onConfirm: () => void run(row.email, "role", () => setMemberRole(row.email, change), `Permissions saved for ${label}.`),
    });
  };

  const toggleBan = (row: MemberRow) => {
    const label = row.username ?? row.email;
    if (row.bannedAt) {
      confirm({
        title: `Unban ${label}?`,
        description: `${label} can sign in again at once, with the ${getRoleDisplayName(row.role)} permissions they held when banned.`,
        confirmLabel: "Unban",
        onConfirm: () => void run(row.email, "unban", () => unbanMember(row.email), `${label} can sign in again.`),
      });
      return;
    }
    confirm({
      title: `Ban ${label}?`,
      description: `${label} is refused on their next request and cannot sign in until an admin unbans them. Their account and edits stay.`,
      confirmLabel: "Ban",
      destructive: true,
      onConfirm: () => void run(row.email, "ban", () => banMember(row.email), `${label} is banned.`),
    });
  };

  const issueReset = (row: MemberRow) =>
    confirm({
      title: `Issue a password reset link for ${row.username ?? row.email}?`,
      description: `You get a one-time link to send ${row.username ?? row.email}; it works once and expires in an hour. Their current password keeps working until they use it, and any earlier reset link for them stops working.`,
      confirmLabel: "Issue reset link",
      onConfirm: () => issueResetNow(row),
    });

  const issueResetNow = (row: MemberRow) =>
    void run(
      row.email,
      "reset",
      async () => {
        const path = await issueMemberReset(row.email);
        setResetLink({ email: row.email, label: row.username ?? row.email, href: new URL(path, window.location.origin).toString(), copied: false, confirmingDismiss: false });
      },
      "",
      false,
    );

  const copyResetLink = async () => {
    if (!resetLink) return;
    try {
      await navigator.clipboard.writeText(resetLink.href);
      setResetLink({ ...resetLink, copied: true });
    } catch {
      setMemberNotice({ email: resetLink.email, tone: "danger", message: "Copy failed. Select the link and copy it by hand." });
    }
  };

  const noticesFor = (email: string | null | undefined): ReactNode => {
    const showNotice = notice && (notice.email === null || email === undefined || notice.email === email);
    const showReset = resetLink && (email === undefined || resetLink.email === email);
    if (!showNotice && !showReset) return null;
    return (
      <>
        {showNotice ? <Notice tone={notice.tone} title={notice.title} message={notice.message} icon={notice.icon} actions={notice.actions} dismiss={() => setMemberNotice(null)} /> : null}
        {showReset ? (
          <Notice
            tone="info" icon="lucide:key-round" title={`Reset link for ${resetLink.label}`} message={(
                <span className="block space-y-1">
                  <span className="block">Send it to them privately. It works once and expires in an hour, and it is not shown again.</span>
                  <span className="block break-all font-mono text-xs" data-testid="reset-link">
                    {resetLink.href}
                  </span>
                </span>
              )} actions={resetLink.confirmingDismiss ? (
                <>
                  <span className="theme-text-secondary text-sm">Close without copying? The link cannot be shown again.</span>
                  <Button type="button" variant="outline" size="sm" onClick={() => setResetLink(null)}>
                    Close it
                  </Button>
                  <Button type="button" variant="ghost" size="sm" onClick={() => setResetLink({ ...resetLink, confirmingDismiss: false })}>
                    Keep it
                  </Button>
                </>
              ) : (
                <>
                  <Button type="button" variant="accent" size="sm" onClick={() => void copyResetLink()}>
                    <Icon icon={resetLink.copied ? "lucide:check" : "lucide:copy"} size={14} />
                    {resetLink.copied ? "Copied" : "Copy link"}
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => (resetLink.copied ? setResetLink(null) : setResetLink({ ...resetLink, confirmingDismiss: true }))}
                  >
                    Dismiss
                  </Button>
                </>
              )}
          />
        ) : null}
      </>
    );
  };
  const notices: ReactNode = noticesFor(undefined);

  return { pending, changeRole, toggleBan, issueReset, notices, noticesFor, setNotice, confirm, dialog };
}
