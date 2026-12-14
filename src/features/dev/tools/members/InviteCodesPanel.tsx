"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import type { FormEvent } from "react";
import { Icon } from "@/components/common/Icon";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { TOUCH_ICON } from "@/components/ui/touchTargets";
import {
  Notice,
  EditorField,
  EditorPanel,
  EditorSegmentedControl,
  EditorStatusPill,
  LoadErrorState,
  ConfirmDialog,
  type ConfirmRequest,
  type EditorStatusPillTone,
} from "@/features/dev/components";
import { useWriteFreeze } from "@/features/dev/components/writeFreeze";
import { getRoleDisplayName, parseGlossaryLocaleGrant, parseProofreadLocaleGrant, roleMeetsFloor } from "@/lib/auth/roles";
import { cn } from "@/lib/utils";
import { LINK_LIST_CLASS, RelativeDay, RowSkeletons } from "../home/homeParts";
import { countNoun } from "../home/homeModel";
import {
  fetchInviteCodes,
  mintInviteCode,
  revokeInviteCode,
  type InviteCodeStatus,
  type InviteCodeSummary,
  type MintedInvite,
} from "./inviteCodeRequests";
import { MemberPermissionFields, usePermissionDraft, type MemberPermissionChange, type ShowRoles } from "./MemberPermissionFields";
import { formatLocaleNames } from "./membersModel";
import { composeInviteMessage, formatInviteExpiry } from "./inviteMessage";

type CopyTarget = "code" | "link" | "message";
type HistoryFilter = "all" | "active";

const COPY_LABEL: Record<CopyTarget, string> = {
  code: "Copy code",
  link: "Copy link",
  message: "Copy message",
};

const STATUS_TONE: Record<InviteCodeStatus, EditorStatusPillTone> = {
  active: "success",
  expired: "neutral",
  exhausted: "info",
  revoked: "danger",
};

const STATUS_LABEL: Record<InviteCodeStatus, string> = {
  active: "Active",
  expired: "Expired",
  exhausted: "Used",
  revoked: "Revoked",
};

const UNCOPIED_WARNING = "You haven’t copied the current code. Keep it to copy it now, or dismiss it permanently. Dismissing leaves it active. Use Revoke in Issued codes to stop it working.";

function inviteTerms({ role, glossaryLocales, proofreadLocales }: MemberPermissionChange, days: number, uses: number) {
  if (!Number.isInteger(days) || days < 1 || days > 365 || !Number.isInteger(uses) || uses < 1 || uses > 100) return null;
  const expiry = new Date(Date.now() + days * 86_400_000).toISOString();
  return (
    <>
      <strong className="theme-text-primary block">{getRoleDisplayName(role)} · {countNoun(uses, "use")}</strong>
      {roleMeetsFloor(role, "contributor") && role !== "contributor" ? <span className="block">Includes Contributor access.</span> : null}
      <span className="block">Translation languages: {formatLocaleNames(glossaryLocales)}.</span>
      <span className="block">Proofreading languages: {formatLocaleNames(proofreadLocales)}.</span>
      <span className="block">Expires {countNoun(days, "day")} after creation (about {formatInviteExpiry(expiry)}).</span>
      <span className="mt-1 block">Anyone with the code can redeem it. Only admins see the note.</span>
    </>
  );
}

type PanelNotice = { tone: "success" | "danger"; message: string };
const mergeUniqueInvites = (
  current: InviteCodeSummary[],
  incoming: InviteCodeSummary[],
) => {
  const incomingById = new Map(incoming.map((invite) => [invite.id, invite]));
  const merged = current.map((invite) => incomingById.get(invite.id) ?? invite);
  const existingIds = new Set(current.map((invite) => invite.id));
  for (const invite of incoming) {
    if (!existingIds.has(invite.id)) merged.push(invite);
  }
  return merged;
};

const FROZEN_WRITE = "Writes are paused, so that was not saved.";
const isFrozenMessage = (message: string) => /frozen|writes are paused/i.test(message);

export type InviteCodesPanelProps = {
  prefillNote?: { text: string; token: number } | null;
  onOpenMember?: (email: string) => boolean;
  nameOf?: (email: string) => string;
  onActiveCountChange?: (count: number | null, partial: boolean) => void;
  onShowRoles?: ShowRoles;
};

export default function InviteCodesPanel({ nameOf, onActiveCountChange, prefillNote, onOpenMember, onShowRoles }: InviteCodesPanelProps = {}) {
  const [invites, setInvites] = useState<InviteCodeSummary[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [continuationCursor, setContinuationCursor] = useState<string | null>(null);
  const [isLoadingHistory, setIsLoadingHistory] = useState(false);
  const loadGeneration = useRef(0);
  const permissions = usePermissionDraft({ role: "contributor", glossaryLocales: [], proofreadLocales: [] });
  const { role, glossaryLocales, proofreadLocales } = permissions.grant;
  const [note, setNote] = useState("");
  const [expiresInDays, setExpiresInDays] = useState("7");
  const [maxUses, setMaxUses] = useState("1");
  const [isMinting, setIsMinting] = useState(false);
  const [mintNotice, setMintNotice] = useState<PanelNotice | null>(null);
  const [minted, setMinted] = useState<MintedInvite | null>(null);
  const [copied, setCopied] = useState<CopyTarget | null>(null);
  const [copyFailed, setCopyFailed] = useState(false);
  const copyGeneration = useRef(0);
  const [anyCopied, setAnyCopied] = useState(false);
  const noteRef = useRef<HTMLInputElement | null>(null);
  const [historyFilter, setHistoryFilter] = useState<HistoryFilter>("all");
  const [revokingId, setRevokingId] = useState<string | null>(null);
  const [listNotice, setListNotice] = useState<PanelNotice | null>(null);
  const { frozen } = useWriteFreeze();
  const [request, setRequest] = useState<ConfirmRequest | null>(null);
  const returnFocus = useRef<HTMLElement | null>(null);
  const confirm = (next: ConfirmRequest, target: HTMLElement | null = null) => {
    returnFocus.current = target;
    setRequest(next);
  };
  const revealRef = useRef<HTMLHeadingElement | null>(null);
  const headingId = useId();
  const formHeadingId = useId();
  const nameFor = (email: string) => (nameOf ? nameOf(email) : email);

  const loadContinuation = useCallback(async function loadContinuation(
    cursor: string,
    generation: number,
  ): Promise<void> {
    setIsLoadingHistory(true);
    setHistoryError(null);
    try {
      const page = await fetchInviteCodes(cursor);
      if (loadGeneration.current !== generation) return;
      setInvites((current) => mergeUniqueInvites(current ?? [], page.invites));
      setContinuationCursor(page.continuationCursor);
      setIsLoadingHistory(false);
    } catch (error) {
      if (loadGeneration.current !== generation) return;
      setHistoryError(
        error instanceof Error ? error.message : "Unable to load invite code history.",
      );
      setIsLoadingHistory(false);
    }
  }, []);

  const reload = useCallback(async (preserveCurrent = false) => {
    const generation = ++loadGeneration.current;
    if (!preserveCurrent) setInvites(null);
    setLoadError(null);
    setHistoryError(null);
    setContinuationCursor(null);
    setIsLoadingHistory(true);
    try {
      const page = await fetchInviteCodes();
      if (loadGeneration.current !== generation) return;
      setInvites(page.invites);
      setContinuationCursor(page.continuationCursor);
      setIsLoadingHistory(false);
    } catch (error) {
      if (loadGeneration.current !== generation) return;
      const message =
        error instanceof Error ? error.message : "Unable to load invite codes.";
      if (preserveCurrent) {
        setHistoryError(message);
      } else {
        setLoadError(message);
      }
      setIsLoadingHistory(false);
    }
  }, []);

  useEffect(() => {
    void reload();
    return () => {
      loadGeneration.current += 1;
    };
  }, [reload]);

  const activeCount = invites === null ? null : invites.filter((invite) => invite.status === "active").length;
  useEffect(() => {
    onActiveCountChange?.(loadError ? null : activeCount, !!continuationCursor);
  }, [activeCount, continuationCursor, loadError, onActiveCountChange]);

  useEffect(() => {
    if (!prefillNote) return;
    setNote(prefillNote.text);
    noteRef.current?.focus({ preventScroll: true });
  }, [prefillNote]);

  useEffect(() => {
    if (!minted) return;
    returnFocus.current = revealRef.current;
    revealRef.current?.focus();
  }, [minted]);

  useEffect(() => {
    if (!request) returnFocus.current?.scrollIntoView?.({ block: "nearest" });
  }, [request]);

  const terms = inviteTerms(permissions.grant, Number(expiresInDays), Number(maxUses));
  const uncopied = !!minted && !anyCopied;
  const dismiss = () => {
    if (!uncopied) {
      setMinted(null);
      return;
    }
    confirm({
      title: "Dismiss without copying?",
      description: UNCOPIED_WARNING,
      cancelLabel: "Keep code",
      confirmLabel: "Dismiss code",
      destructive: true,
      onConfirm: () => setMinted(null),
    });
  };

  const handleMint = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (isMinting || permissions.hint || !terms) return;
    if (!uncopied && role === "contributor" && !proofreadLocales.length && Number(maxUses) === 1) {
      void mint();
      return;
    }
    confirm({
      title: uncopied ? "Replace the uncopied code?" : `Create ${getRoleDisplayName(role)} invite code?`,
      description: (
        <>
          {uncopied ? <span className="theme-warning-text-strong mb-3 block">{UNCOPIED_WARNING}</span> : null}
          {terms}
          {note.trim() ? <span className="mt-1 block wrap-anywhere">Private note: {note.trim()}</span> : null}
        </>
      ),
      cancelLabel: uncopied ? "Keep code" : "Cancel",
      confirmLabel: uncopied ? "Dismiss and create invite code" : "Create invite code",
      destructive: uncopied,
      onConfirm: mint,
    }, uncopied ? revealRef.current : null);
  };

  const mint = async () => {
    setMintNotice(null);
    setIsMinting(true);
    try {
      const result = await mintInviteCode({
        role,
        glossaryLocales: parseGlossaryLocaleGrant(role, glossaryLocales),
        proofreadLocales: parseProofreadLocaleGrant(role, proofreadLocales, glossaryLocales),
        note: note.trim() || undefined,
        expiresInDays: Number(expiresInDays),
        maxUses: Number(maxUses),
      });
      setMinted(result);
      setCopied(null);
      setCopyFailed(false);
      setAnyCopied(false);
      copyGeneration.current += 1;
      setNote("");
      setInvites((current) => [result.invite, ...(current ?? [])]);
      void reload(true);
    } catch (error) {
      returnFocus.current = null;
      const message = error instanceof Error ? error.message : "Unable to create an invite code.";
      setMintNotice({ tone: "danger", message: isFrozenMessage(message) || frozen ? FROZEN_WRITE : message });
    } finally {
      setIsMinting(false);
    }
  };

  const inviteUrl = minted
    ? `${typeof window === "undefined" ? "" : window.location.origin}/invite?code=${encodeURIComponent(minted.code)}`
    : "";

  const inviteMessage = minted
    ? composeInviteMessage({ invite: minted.invite, code: minted.code, url: inviteUrl })
    : "";

  const copy = async (kind: CopyTarget) => {
    const generation = ++copyGeneration.current;
    const text = kind === "code" ? (minted?.code ?? "") : kind === "link" ? inviteUrl : inviteMessage;
    try {
      await navigator.clipboard.writeText(text);
      if (generation !== copyGeneration.current) return;
      setCopied(kind);
      setAnyCopied(true);
      setCopyFailed(false);
    } catch {
      if (generation !== copyGeneration.current) return;
      setCopied(null);
      setCopyFailed(true);
    }
  };

  const copyButton = (kind: CopyTarget, variant: "accent" | "outline" = "outline") => (
    <Button type="button" variant={variant} size="sm" className="shrink-0" onClick={() => void copy(kind)}>
      <Icon icon={copied === kind ? "lucide:check" : "lucide:copy"} size={14} />
      {copied === kind ? "Copied" : COPY_LABEL[kind]}
    </Button>
  );

  const historyOption = (value: HistoryFilter, label: string, count: number | null) => ({
    value,
    label: count === null ? label : <>{label}<span className="sr-only">{`, ${count}${continuationCursor ? " loaded" : ""}`}</span></>,
    badge: count === null ? undefined : <span aria-hidden>{count}</span>,
  });

  const visibleInvites =
    invites && historyFilter === "active"
      ? invites.filter((invite) => invite.status === "active")
      : invites;

  const handleRevoke = async (invite: InviteCodeSummary) => {
    setListNotice(null);
    setRevokingId(invite.id);
    try {
      await revokeInviteCode(invite.id);
      setMinted((current) => current?.invite.id === invite.id ? null : current);
      const revokedAt = new Date().toISOString();
      setInvites((current) =>
        (current ?? []).map((row) =>
          row.id === invite.id ? { ...row, revokedAt, status: "revoked" } : row,
        ),
      );
      setListNotice({
        tone: "success",
        message: `Invite revoked${invite.note ? ` for ${invite.note}` : ""}. The code no longer creates an account.`,
      });
      void reload(true);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Unable to revoke the invite code.";
      setListNotice({ tone: "danger", message: isFrozenMessage(message) || frozen ? FROZEN_WRITE : message });
    } finally {
      setRevokingId(null);
    }
  };

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[minmax(20rem,26rem)_minmax(0,1fr)] lg:items-start xl:gap-8">
      <div className="min-w-0 space-y-4">
        {minted ? (
          <EditorPanel className="overflow-visible" role="region" aria-label="New invite code">
            <div className="space-y-4 px-4 py-4 sm:px-5">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 space-y-1">
                  <h3
                    ref={revealRef}
                    tabIndex={-1}
                    className="theme-focus-ring theme-accent-heading scroll-mt-24 text-base font-semibold"
                  >
                    {`${getRoleDisplayName(minted.invite.role)} invite ready`}
                  </h3>
                  <p className="theme-warning-text-strong flex items-start gap-1.5 text-sm font-medium">
                    <Icon icon="lucide:eye-off" size={14} className="mt-0.5 shrink-0" />
                    Copy this now. It will not be shown again.
                  </p>
                </div>
                <Button type="button" variant="ghost" size="sm" className="-mr-2 shrink-0" onClick={dismiss}>
                  Dismiss
                </Button>
              </div>
              <div className="space-y-2">
                <pre
                  aria-label="Message to send"
                  className="theme-text-primary max-h-64 overflow-y-auto whitespace-pre-wrap break-words rounded-control border border-subtle bg-subtle p-3 font-sans text-sm"
                >
                  {inviteMessage}
                </pre>
                {copyButton("message", "accent")}
              </div>
              <dl className="space-y-3 text-sm">
                <div className="space-y-1">
                  <dt className="type-meta-label theme-text-faint">Code</dt>
                  <dd className="flex flex-wrap items-center gap-2">
                    <code
                      data-testid="minted-invite-code"
                      className="min-w-0 break-all rounded-control border border-subtle bg-subtle px-2 py-1 font-mono text-sm text-primary"
                    >
                      {minted.code}
                    </code>
                    {copyButton("code")}
                  </dd>
                </div>
                <div className="space-y-1">
                  <dt className="type-meta-label theme-text-faint">Link</dt>
                  <dd className="flex flex-wrap items-center gap-2">
                    <span className="theme-text-secondary min-w-0 break-all text-xs" data-testid="minted-invite-link">
                      {inviteUrl}
                    </span>
                    {copyButton("link")}
                  </dd>
                </div>
              </dl>
              {copyFailed ? (
                <Notice placement="inline" tone="danger" dismiss={() => setCopyFailed(false)}>
                  Copy failed. Select the text and copy it by hand.
                </Notice>
              ) : null}
              <p className="theme-text-faint text-xs">
                {getRoleDisplayName(minted.invite.role)}{" "}
                invite, expires {formatInviteExpiry(minted.invite.expiresAt)},{" "}
                {minted.invite.maxUses}{" "}
                {minted.invite.maxUses === 1 ? "use" : "uses"}.
                {roleMeetsFloor(minted.invite.role, "translator") && ` Translation languages: ${formatLocaleNames(minted.invite.glossaryLocales ?? [])}.`}
                {minted.invite.proofreadLocales?.length ? ` Proofreading languages: ${formatLocaleNames(minted.invite.proofreadLocales)}.` : null}
              </p>
            </div>
          </EditorPanel>
        ) : null}

        <EditorPanel className="overflow-visible">
          <form onSubmit={handleMint} aria-labelledby={formHeadingId}>
            <div className="space-y-1 px-4 pt-4 sm:px-5">
              <h3 id={formHeadingId} className="theme-text-primary text-base font-semibold">
                <span className="sr-only">Mint an invite code: </span>
                New invite code
              </h3>
            </div>
            <div className="space-y-5 px-4 py-4 sm:px-5">
              <MemberPermissionFields
                label="Invite permissions"
                permissions={permissions}
                disabled={isMinting}
                onShowRoles={onShowRoles}
              />
              <EditorField label="Note" htmlFor="invite-note" description="A private reminder of who the invite is for.">
                <Input
                  ref={noteRef}
                  disabled={isMinting}
                  id="invite-note"
                  value={note}
                  onChange={(event) => setNote(event.target.value)}
                  maxLength={200}
                  placeholder="Ada, for the pharmacology pass"
                  className="text-[16px] md:text-sm"
                />
              </EditorField>
              <div className="grid grid-cols-2 gap-3">
                <EditorField label="Expires in (days)" htmlFor="invite-expiry">
                  <Input
                    disabled={isMinting}
                    id="invite-expiry"
                    type="number"
                    inputMode="numeric"
                    min={1}
                    max={365}
                    step={1}
                    value={expiresInDays}
                    onChange={(event) => setExpiresInDays(event.target.value)}
                    required
                    className="text-[16px] tabular-nums md:text-sm"
                  />
                </EditorField>
                <EditorField label="Uses" htmlFor="invite-uses">
                  <Input
                    disabled={isMinting}
                    id="invite-uses"
                    type="number"
                    inputMode="numeric"
                    min={1}
                    max={100}
                    step={1}
                    value={maxUses}
                    onChange={(event) => setMaxUses(event.target.value)}
                    required
                    className="text-[16px] tabular-nums md:text-sm"
                  />
                </EditorField>
              </div>
              <p className="theme-text-secondary text-sm leading-relaxed" aria-live="polite" aria-atomic="true">
                {terms ?? "Expiry takes 1 to 365 days and uses 1 to 100."}
              </p>
            </div>
            <div className="theme-portal-rule space-y-2.5 border-t px-4 py-3 sm:px-5">
              {mintNotice ? (
                <Notice placement="inline" tone={mintNotice.tone} dismiss={() => setMintNotice(null)}>
                  {mintNotice.message}
                </Notice>
              ) : null}
              <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                <Button
                  type="submit"
                  variant="accent"
                  size="sm"
                  disabled={isMinting || !!permissions.hint || !terms}
                  aria-busy={isMinting || undefined}
                >
                  <Icon icon="lucide:ticket-plus" size={14} />
                  {isMinting ? "Creating" : "Create invite code"}
                </Button>
                <p role="status" className={cn("min-w-0 flex-1 text-xs", permissions.hint ? "theme-warning-text-strong" : "theme-text-faint")}>
                  {permissions.hint ?? "The code is shown once, right here."}
                </p>
              </div>
            </div>
          </form>
        </EditorPanel>
      </div>

      <section aria-labelledby={headingId} className="min-w-0 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
          <h3 id={headingId} className="type-meta-label theme-text-muted">
            Issued codes
          </h3>
          <div className="flex items-center gap-1">
            <EditorSegmentedControl
              label="Show codes"
              value={historyFilter}
              onChange={(value) => setHistoryFilter(value as HistoryFilter)}
              options={[
                historyOption("all", "All", invites?.length ?? null),
                historyOption("active", "Active", activeCount),
              ]}
            />
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className={cn("h-8 w-8", TOUCH_ICON)}
              onClick={() => void reload()}
              disabled={isLoadingHistory && invites === null}
              aria-busy={isLoadingHistory || undefined}
              aria-label="Refresh invite codes"
              title="Refresh"
            >
              <Icon icon="lucide:refresh-cw" size={14} className={cn(isLoadingHistory && "motion-safe:animate-spin")} />
            </Button>
          </div>
        </div>
        {continuationCursor ? <p className="theme-text-muted text-xs">Counts include loaded codes only.</p> : null}
        {listNotice ? (
          <Notice placement="inline" tone={listNotice.tone} dismiss={() => setListNotice(null)}>
            {listNotice.message}
          </Notice>
        ) : null}

        {loadError ? (
          <LoadErrorState what="invite codes" message={loadError} onRetry={() => void reload()} />
        ) : invites === null ? (
          <RowSkeletons rows={4} label="invite codes" />
        ) : invites.length === 0 ? (
          <p className="theme-text-muted flex items-start gap-2 text-sm">
            <Icon icon="lucide:ticket" size={16} className="theme-text-faint mt-0.5 shrink-0" />
            No invite codes yet. Create one to bring someone in.
          </p>
        ) : visibleInvites?.length === 0 ? (
          <p className="theme-text-muted text-sm">
            No active codes{continuationCursor ? " in the codes loaded so far" : ""}.{" "}
            <Button type="button" variant="link" size="auto" className="text-sm" onClick={() => setHistoryFilter("all")}>
              Show every code
            </Button>
          </p>
        ) : (
          <ul className={LINK_LIST_CLASS} aria-label="Invite codes">
            {(visibleInvites ?? []).map((invite) => (
              <li key={invite.id} className="flex flex-col gap-2 px-2.5 py-3 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <EditorStatusPill tone={STATUS_TONE[invite.status]}>{STATUS_LABEL[invite.status]}</EditorStatusPill>
                    <span className="theme-text-primary text-sm font-medium">{getRoleDisplayName(invite.role)}</span>
                    {invite.note ? (
                      <span className="theme-text-secondary min-w-0 break-words text-sm">{invite.note}</span>
                    ) : null}
                  </div>
                  {roleMeetsFloor(invite.role, "translator") ? (
                    <p className="theme-text-muted text-xs">Translation languages: {formatLocaleNames(invite.glossaryLocales ?? [])}</p>
                  ) : null}
                  {invite.proofreadLocales?.length ? (
                    <p className="theme-text-muted text-xs">Proofreading languages: {formatLocaleNames(invite.proofreadLocales)}</p>
                  ) : null}
                  <p className="theme-text-faint flex flex-wrap items-center gap-x-1.5 text-xs">
                    <span className="tabular-nums">{`${invite.redemptions.length} of ${invite.maxUses} used`}</span>
                    <span aria-hidden>·</span>
                    <span>
                      <RelativeDay iso={invite.createdAt} prefix="Created" /> by {nameFor(invite.createdBy)}
                    </span>
                    <span aria-hidden>·</span>
                    {invite.status === "revoked" && invite.revokedAt ? (
                      <RelativeDay iso={invite.revokedAt} prefix="Revoked" />
                    ) : (
                      <time dateTime={invite.expiresAt}>{invite.status === "active" ? "Closes" : "Closed"} {formatInviteExpiry(invite.expiresAt)}</time>
                    )}
                  </p>
                  {invite.redemptions.length > 0 ? (
                    <p className="theme-text-muted text-xs">
                      Redeemed by{" "}
                      {invite.redemptions.map((entry, index) => (
                        <span key={`${entry.email}:${entry.at}`}>
                          {index > 0 ? ", " : null}
                          {onOpenMember ? (
                            <Button
                              type="button"
                              variant="link"
                              size="auto"
                              className="text-xs"
                              title={`Open ${nameFor(entry.email)} in Members`}
                              onClick={() => onOpenMember(entry.email)}
                            >
                              {nameFor(entry.email)}
                            </Button>
                          ) : (
                            nameFor(entry.email)
                          )}
                        </span>
                      ))}
                    </p>
                  ) : null}
                </div>
                {invite.status === "active" ? (
                  <Button
                    type="button"
                    variant="ghostDestructive"
                    size="sm"
                    className="-ml-2 self-start sm:ml-0"
                    disabled={revokingId === invite.id}
                    aria-busy={revokingId === invite.id || undefined}
                    onClick={() =>
                      confirm({
                        title: `Revoke this ${getRoleDisplayName(invite.role)} invite?`,
                        description: `${invite.note ? `The code noted "${invite.note}". ` : ""}Anyone holding this code can no longer create an account with it (${invite.redemptions.length} of ${invite.maxUses} uses spent). This cannot be undone; create a new code if they still need one.`,
                        confirmLabel: "Revoke invite",
                        destructive: true,
                        onConfirm: () => handleRevoke(invite),
                      })
                    }
                    aria-label={`Revoke invite${invite.note ? ` for ${invite.note}` : ""}`}
                  >
                    <Icon icon="lucide:ban" size={14} />
                    {revokingId === invite.id ? "Revoking" : "Revoke"}
                  </Button>
                ) : null}
              </li>
            ))}
          </ul>
        )}
        {isLoadingHistory && invites !== null && invites.length > 0 ? (
          <p className="theme-text-faint text-sm" role="status">
            Loading older codes
          </p>
        ) : continuationCursor && !historyError && invites !== null ? (
          <div className="flex flex-wrap items-center gap-3">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                const generation = loadGeneration.current;
                void loadContinuation(continuationCursor, generation);
              }}
            >
              Load older codes
            </Button>
            <span className="theme-text-faint text-xs tabular-nums">{`${countNoun(invites.length, "code")} loaded`}</span>
          </div>
        ) : null}
        {historyError ? (
          <LoadErrorState
            what="older invite codes"
            message={historyError}
            onRetry={() => {
              if (continuationCursor) {
                const generation = ++loadGeneration.current;
                void loadContinuation(continuationCursor, generation);
              } else {
                void reload(true);
              }
            }}
          />
        ) : null}
      </section>
      <ConfirmDialog request={request} onClose={() => setRequest(null)} returnFocus={returnFocus} />
    </div>
  );
}
