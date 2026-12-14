"use client";

import { useCallback, useEffect, useState, type ReactNode } from "react";
import { useSession } from "next-auth/react";

import { Icon } from "@/components/common/Icon";
import { StateCard } from "@/components/common/StateCard";
import { EditorSection, EditorStatusPill, LoadErrorState } from "@/features/dev/components";
import { findDevTab } from "@/features/dev/pages/devTabRegistry";
import {
  INBOX_BADGE_PARTS,
  inboxTotalFor,
  invalidateDevRailBadge,
  useDevRailBadgeReadings,
  type InboxTotal,
} from "@/features/dev/pages/useDevRailBadges";
import { languageLabel } from "@/features/dev/tools/glossary/glossaryModel";
import { fetchInviteCodes, type InviteCodeSummary } from "@/features/dev/tools/members/inviteCodeRequests";
import type { MemberSubmission } from "@/features/dev/tools/my-reports/myReportsModel";
import { STATUS_LABELS, STATUS_PILL_TONE, type ProposalSummary } from "@/features/dev/tools/queue/queueModel";
import { INTAKE_STATUS_LABEL, INTAKE_STATUS_TONE } from "@/features/intake/intakeStatus";
import { approvedGlossaryLocales, getRoleDisplayName, type AppRole } from "@/lib/auth/roles";
import { cn } from "@/lib/utils";
import { devHref } from "@/utils/devHref";

import {
  ADMIN_WAITING_ROWS,
  INVITE_CLOSING_DAYS,
  countNoun,
  describeDay,
  glossaryInboxHref,
  homeCardSetsFor,
  readHomeCount,
} from "./homeModel";
import {
  CappedList,
  CountFailureLine,
  CountValue,
  HeadingCount,
  LINK_LIST_CLASS,
  LinkRow,
  OnwardLink,
  RelativeDay,
  RowSkeletons,
  SectionNote,
} from "./homeParts";
import {
  fetchHomeReports,
  fetchLocaleInboxTotal,
  fetchMyWork,
  fetchOwnProfile,
  type HomeProfile,
  type MyWork,
} from "./homeRequests";

type HomeTabProps = {
  role: AppRole | null;
  profileKey: string;
};

const STAGGER = 0.05;

function toolLabel(id: string, role: AppRole | null): string {
  const tab = findDevTab(id);
  if (!tab) return id;
  return tab.labelFor?.(role) ?? tab.label;
}

function useHomeRead<T>(read: () => Promise<T>, fallback: string) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    setError(null);
    try {
      setData(await read());
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : fallback);
    }
  }, [read, fallback]);
  useEffect(() => {
    void load();
  }, [load]);
  return { data, error, load };
}

function formatClock(time: number): string {
  return new Date(time).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
}

function InboxLead({ total }: { total: InboxTotal }) {
  const allClear = total.kind === "known" && total.count === 0 && !total.stale;
  return (
    <a
      href={devHref({ type: "dev", tab: "inbox" })}
      className="theme-dev-link-row theme-dev-link-lead group flex min-h-16 items-center gap-3 rounded-card px-3.5 py-3 transition-colors motion-reduce:transition-none"
    >
      <span className="min-w-0 flex-1">
        <span className="theme-text-primary block text-base font-semibold">Inbox</span>
        <span className="theme-text-muted block text-xs">All queues in one list</span>
      </span>
      {allClear ? (
        <span className="theme-text-secondary inline-flex items-center gap-1.5 text-sm font-medium">
          <Icon icon="lucide:circle-check" size={16} className="theme-success-text-strong" />
          All clear
          <span className="sr-only">, nothing waiting</span>
        </span>
      ) : (
        <span className="text-xl">
          <CountValue count={total} />
          {total.kind === "known" || total.kind === "at-least" ? (
            <span aria-hidden className="theme-text-muted ml-1.5 text-xs">waiting</span>
          ) : null}
        </span>
      )}
      <Icon icon="lucide:chevron-right" size={18} className="theme-dev-link-row-chevron shrink-0" />
    </a>
  );
}

function AdminWaitingCard({ delay }: { delay: number }) {
  const readings = useDevRailBadgeReadings();
  const total = inboxTotalFor(readings);
  const failed = INBOX_BADGE_PARTS.filter((badge) => readings[badge].failed);
  const times = INBOX_BADGE_PARTS.map((badge) => readings[badge].updatedAt).filter((time): time is number => time !== null);
  const oldest = times.length === INBOX_BADGE_PARTS.length ? Math.min(...times) : null;

  return (
    <EditorSection
      icon="lucide:inbox"
      title="Waiting on admins"
      description="Open the Inbox to work through everything, or one queue for its full review."
      delay={delay}
    >
      <InboxLead total={total} />
      {failed.length > 0 ? (
        <CountFailureLine failed={failed.length} onRetry={() => failed.forEach(invalidateDevRailBadge)} />
      ) : null}
      <ul aria-label="Queues" className={LINK_LIST_CLASS}>
        {ADMIN_WAITING_ROWS.map((row) => (
          <li key={row.label}>
            <LinkRow href={row.href} trailing={<CountValue count={readHomeCount(readings[row.badge], row.part)} />}>
              {row.label}
            </LinkRow>
          </li>
        ))}
      </ul>
      {oldest !== null && failed.length === 0 ? (
        <p className="theme-text-faint text-xs">{`Counted at ${formatClock(oldest)}. Counts refresh automatically.`}</p>
      ) : null}
    </EditorSection>
  );
}

function SummaryRow({ children, meta, trailing }: { children: ReactNode; meta: ReactNode; trailing: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col items-start gap-1.5 px-2.5 py-2 text-sm sm:flex-row sm:items-center sm:justify-between sm:gap-3">
      <div className="min-w-0 max-w-full">
        <p className="theme-text-primary line-clamp-2 break-words font-medium">{children}</p>
        <p className="theme-text-faint mt-0.5 text-xs">{meta}</p>
      </div>
      <div className="shrink-0">{trailing}</div>
    </div>
  );
}

function InviteRow({ invite }: { invite: InviteCodeSummary }) {
  const closes = describeDay(invite.expiresAt);
  const closingSoon = closes !== null && closes.days >= 0 && closes.days <= INVITE_CLOSING_DAYS;
  const remaining = invite.maxUses - invite.redemptions.length;
  return (
    <SummaryRow
      meta={
        <>
          {`${countNoun(remaining, "use")} left`}
          {invite.note ? <span className="line-clamp-2 break-words">{invite.note}</span> : null}
        </>
      }
      trailing={
        closes ? (
          <time
            dateTime={invite.expiresAt}
            title={closes.full}
            className={cn("text-xs", closingSoon ? "theme-warning-text-strong font-medium" : "theme-text-muted")}
          >
            {closes.days < 0 ? `Closed ${closes.relative}` : `Closes ${closes.relative}`}
          </time>
        ) : null
      }
    >
      {getRoleDisplayName(invite.role)} invite
    </SummaryRow>
  );
}

function RecentInvitesCard({ delay }: { delay: number }) {
  const { data: page, error, load } = useHomeRead(fetchInviteCodes, "Unable to load invite codes.");
  const invites = page?.invites.filter((invite) => invite.status === "active");

  return (
    <EditorSection
      icon="lucide:ticket"
      title="Recent active invites"
      description="Codes with uses left among the most recent invites."
      actions={invites?.length ? <HeadingCount>{`${invites.length} active`}</HeadingCount> : null}
      delay={delay}
    >
      {error ? (
        <LoadErrorState what="recent invites" message={error} onRetry={() => void load()} />
      ) : !invites ? (
        <RowSkeletons label="recent invites" />
      ) : invites.length === 0 ? (
        <SectionNote icon="lucide:ticket-check">
          {page?.continuationCursor
            ? "No recent codes are active. Older codes may still have uses left."
            : "No active invite codes."}
        </SectionNote>
      ) : (
        <CappedList
          items={invites}
          getKey={(invite) => invite.id}
          label="Recent active invites"
          noun="invites"
          renderItem={(invite) => <InviteRow invite={invite} />}
        />
      )}
      <OnwardLink href={`${devHref({ type: "dev", tab: "people" })}#invites`}>View all invites</OnwardLink>
    </EditorSection>
  );
}

function openProposalsInOrder(proposals: readonly ProposalSummary[]): ProposalSummary[] {
  return [...proposals].sort(
    (a, b) => Number(b.status === "changes_requested") - Number(a.status === "changes_requested"),
  );
}

function ProposalRow({ proposal }: { proposal: ProposalSummary }) {
  const comments = proposal.commentCount > 0 ? countNoun(proposal.commentCount, "comment") : null;
  return (
    <LinkRow
      href={devHref({ type: "dev", tab: "queue", slug: proposal._id })}
      stackOnPhone
      meta={
        <>
          <RelativeDay iso={proposal.updatedAt} prefix="Updated" />
          {comments ? ` · ${comments}` : null}
        </>
      }
      trailing={<EditorStatusPill tone={STATUS_PILL_TONE[proposal.status]}>{STATUS_LABELS[proposal.status]}</EditorStatusPill>}
    >
      <span className="theme-text-primary font-medium">{proposal.summary}</span>
    </LinkRow>
  );
}

function EditorWorkCards({ role, delay }: { role: AppRole | null; delay: number }) {
  const { data: work, error, load } = useHomeRead<MyWork>(fetchMyWork, "Unable to load your drafts and proposals.");
  const articlesLabel = toolLabel("articles", role);
  const queueLabel = toolLabel("queue", role);

  if (error) {
    return (
      <EditorSection icon="lucide:file-pen-line" title="My drafts and proposals" delay={delay}>
        <LoadErrorState what="your drafts and proposals" message={error} onRetry={() => void load()} />
      </EditorSection>
    );
  }

  const proposals = work ? openProposalsInOrder(work.proposals) : [];
  const returned = proposals.filter((proposal) => proposal.status === "changes_requested").length;

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-x-12 gap-y-10 lg:grid-cols-2">
      <EditorSection
        icon="lucide:file-pen-line"
        title="My drafts"
        description="Article drafts you saved and have not submitted or published."
        actions={work && work.drafts.length > 0 ? <HeadingCount>{countNoun(work.drafts.length, "draft")}</HeadingCount> : null}
        delay={delay}
      >
        {work === null ? (
          <RowSkeletons label="your drafts" />
        ) : work.drafts.length === 0 ? (
          <div className="space-y-1">
            <SectionNote icon="lucide:file-plus">No saved drafts. A draft you save while editing an article waits here.</SectionNote>
            <OnwardLink href={devHref({ type: "dev", tab: "articles" })}>{`Open ${articlesLabel}`}</OnwardLink>
          </div>
        ) : (
          <CappedList
            items={work.drafts}
            getKey={(draft) => draft.slug}
            label="Saved drafts"
            noun="drafts"
            renderItem={(draft) => (
              <LinkRow
                href={devHref({ type: "dev", tab: "articles", slug: draft.slug })}
                trailing={
                  <span className="theme-text-muted text-xs">
                    <RelativeDay iso={draft.updatedAt} prefix="Saved" />
                  </span>
                }
              >
                <span className="theme-text-primary font-medium">{draft.title}</span>
              </LinkRow>
            )}
          />
        )}
      </EditorSection>
      <EditorSection
        icon="lucide:send"
        title="My open proposals"
        description="Waiting for a reviewer, or returned to you for changes."
        actions={
          returned > 0 ? (
            <HeadingCount>{`${returned} returned`}</HeadingCount>
          ) : proposals.length > 0 ? (
            <HeadingCount>{`${proposals.length} open`}</HeadingCount>
          ) : null
        }
        delay={delay + STAGGER}
      >
        {work === null ? (
          <RowSkeletons label="your open proposals" />
        ) : proposals.length === 0 ? (
          <div className="space-y-1">
            <SectionNote icon="lucide:send">No open proposals.</SectionNote>
            <OnwardLink href={devHref({ type: "dev", tab: "queue" })}>{`Open ${queueLabel}`}</OnwardLink>
          </div>
        ) : (
          <CappedList
            items={proposals}
            getKey={(proposal) => proposal._id}
            label="Open proposals"
            noun="proposals"
            renderItem={(proposal) => <ProposalRow proposal={proposal} />}
          />
        )}
      </EditorSection>
    </div>
  );
}

type LocaleCount = { kind: "loading" } | { kind: "unknown" } | { kind: "known"; count: number };

function LanguageName({ locale }: { locale: string }) {
  const label = languageLabel(locale);
  const match = /^(.*) \((.*)\)$/.exec(label);
  if (!match) return <span lang={locale}>{label}</span>;
  return (
    <>
      <span lang={locale}>{match[1]}</span>
      <span className="theme-text-muted font-normal">{` (${match[2]})`}</span>
    </>
  );
}

function spokenLocaleCount(count: LocaleCount): string {
  if (count.kind === "loading") return "loading";
  if (count.kind === "unknown") return "count did not load";
  return count.count === 0 ? "nothing waiting" : `${count.count} waiting`;
}

function TranslatorInboxCard({ locales, delay }: { locales: readonly string[]; delay: number }) {
  const [counts, setCounts] = useState<Record<string, LocaleCount>>({});
  const localeKey = locales.join(",");

  const load = useCallback(() => {
    const codes = localeKey ? localeKey.split(",") : [];
    setCounts(Object.fromEntries(codes.map((code) => [code, { kind: "loading" }])));
    for (const code of codes) {
      fetchLocaleInboxTotal(code).then(
        (count) => setCounts((current) => ({ ...current, [code]: { kind: "known", count } })),
        () => setCounts((current) => ({ ...current, [code]: { kind: "unknown" } })),
      );
    }
  }, [localeKey]);

  useEffect(() => {
    load();
  }, [load]);

  const values = Object.values(counts);
  const unknown = values.filter((count) => count.kind === "unknown").length;
  const waiting = values.every((count) => count.kind === "known")
    ? values.reduce((sum, count) => sum + (count.kind === "known" ? count.count : 0), 0)
    : null;

  return (
    <EditorSection
      icon="lucide:languages"
      title="Translation inbox"
      description="Items waiting for review in each language you hold."
      actions={waiting !== null && locales.length > 0 ? <HeadingCount>{waiting === 0 ? "All clear" : `${waiting} waiting`}</HeadingCount> : null}
      delay={delay}
    >
      {locales.length === 0 ? (
        <SectionNote icon="lucide:languages">No language is assigned to you yet. Ask an admin to grant one.</SectionNote>
      ) : (
        <>
          {unknown > 0 ? <CountFailureLine failed={unknown} onRetry={load} /> : null}
          <ul aria-label="Languages" className={LINK_LIST_CLASS}>
            {locales.map((locale) => {
              const count = counts[locale] ?? { kind: "loading" };
              const name = languageLabel(locale);
              const empty = count.kind === "known" && count.count === 0;
              return (
                <li key={locale}>
                  <LinkRow
                    href={glossaryInboxHref(locale)}
                    label={`${name}, ${spokenLocaleCount(count)}. ${empty ? "Open" : "Continue"} in ${name}`}
                    trailing={
                      <>
                        {empty ? (
                          <span className="theme-text-faint text-xs">Nothing waiting</span>
                        ) : (
                          <CountValue count={count.kind === "known" ? { ...count, stale: false } : count} />
                        )}
                        <span className={cn("text-xs font-medium", empty ? "theme-text-faint" : "text-dose-accent-strong")}>
                          {empty ? "Open" : "Continue"}
                        </span>
                      </>
                    }
                  >
                    <span className="theme-text-primary font-medium">
                      <LanguageName locale={locale} />
                    </span>
                  </LinkRow>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </EditorSection>
  );
}

const PROFILE_CHECKS: readonly { label: string; done: (profile: HomeProfile) => boolean }[] = [
  { label: "Display name", done: (profile) => profile.displayName.trim() !== "" },
  { label: "Short bio", done: (profile) => profile.bio.trim() !== "" },
  { label: "Profile picture", done: (profile) => Boolean(profile.avatarUrl || profile.storedAvatarUrl || profile.avatarR2Key) },
  { label: "At least one link", done: (profile) => profile.links.length > 0 },
];

function ContributorProfileCard({ profileKey, delay }: { profileKey: string; delay: number }) {
  const read = useCallback(async () => {
    if (!profileKey) throw new Error("Your profile key is not known yet. Sign out and back in.");
    return fetchOwnProfile(profileKey);
  }, [profileKey]);
  const { data: profile, error, load } = useHomeRead(read, "Unable to load your profile.");

  const profileHref = devHref({ type: "dev", tab: "contributors", filter: "me" });
  const done = profile ? PROFILE_CHECKS.filter((check) => check.done(profile)).length : 0;

  return (
    <EditorSection
      icon="lucide:user-round-pen"
      title="Your profile"
      description="Your public contributor page. Your name and picture appear on what you write."
      actions={profile ? <HeadingCount>{`${done} of ${PROFILE_CHECKS.length} done`}</HeadingCount> : null}
      delay={delay}
    >
      {error ? (
        <LoadErrorState what="your profile" message={error} onRetry={() => void load()} />
      ) : profile === null ? (
        <RowSkeletons rows={4} label="your profile" />
      ) : (
        <>
          {done === PROFILE_CHECKS.length ? (
            <SectionNote icon="lucide:circle-check" tone="success">Your profile is complete.</SectionNote>
          ) : null}
          <ul aria-label="Profile checklist" className={LINK_LIST_CLASS}>
            {PROFILE_CHECKS.map((check) => {
              const complete = check.done(profile);
              return (
                <li key={check.label} className="flex min-h-11 items-center gap-3 px-2.5 py-2 text-sm">
                  <Icon
                    icon={complete ? "lucide:circle-check" : "lucide:circle-dashed"}
                    size={18}
                    className={complete ? "theme-success-text-strong" : "theme-text-faint"}
                  />
                  <span className={complete ? "theme-text-muted" : "theme-text-primary font-medium"}>{check.label}</span>
                  <span className={cn("ml-auto shrink-0 text-xs", complete ? "theme-text-faint" : "font-semibold text-dose-accent-strong")}>
                    {complete ? "Done" : "To do"}
                  </span>
                </li>
              );
            })}
          </ul>
        </>
      )}
      {profileKey ? <OnwardLink href={profileHref}>Edit profile</OnwardLink> : null}
    </EditorSection>
  );
}

function SubmissionRow({ submission }: { submission: MemberSubmission }) {
  return (
    <SummaryRow
      meta={<RelativeDay iso={submission.submitted_at} prefix="Submitted" />}
      trailing={
        <EditorStatusPill tone={INTAKE_STATUS_TONE[submission.status]}>
          {INTAKE_STATUS_LABEL[submission.status]}
        </EditorStatusPill>
      }
    >
      {submission.title}
    </SummaryRow>
  );
}

function ContributorReportsCard({ delay }: { delay: number }) {
  const { data: reports, error, load } = useHomeRead(fetchHomeReports, "Unable to load your trip reports.");
  const href = devHref({ type: "dev", tab: "my-reports" });
  const hasDecisions = reports?.submissions.some(({ status }) =>
    status === "accepted" || status === "published" || status === "rejected",
  );

  return (
    <EditorSection
      icon="lucide:book-open-text"
      title="Your trip reports"
      description="Check My reports for decisions and feedback. Decisions aren’t emailed."
      actions={reports?.submissions.length ? <HeadingCount>{countNoun(reports.submissions.length, "submission")}</HeadingCount> : null}
      delay={delay}
    >
      {error ? (
        <LoadErrorState what="your trip reports" message={error} onRetry={() => void load()} />
      ) : reports === null ? (
        <RowSkeletons label="your trip reports" />
      ) : reports.submissions.length === 0 && reports.publishedCount === 0 ? (
        <>
          <SectionNote icon="lucide:book-open-text">No trip reports yet.</SectionNote>
          <OnwardLink href="/reports/submit">Submit a trip report</OnwardLink>
        </>
      ) : (
        <>
          {reports.submissions.length > 0 ? (
            <>
              <CappedList
                items={reports.submissions}
                getKey={(submission) => submission.id}
                label="Your submissions"
                noun="submissions"
                renderItem={(submission) => <SubmissionRow submission={submission} />}
              />
              <OnwardLink href={`${href}#my-reports-submissions`}>
                {hasDecisions ? "View decisions" : "View submissions"}
              </OnwardLink>
            </>
          ) : null}
          {reports.publishedCount > 0 ? (
            <div className={LINK_LIST_CLASS}>
              <LinkRow
                href={`${href}#my-reports-published`}
                trailing={<CountValue count={{ kind: "known", count: reports.publishedCount, stale: false }} noun="published" />}
              >
                Published reports
              </LinkRow>
            </div>
          ) : null}
        </>
      )}
    </EditorSection>
  );
}

function HomeIntro({ name, role }: { name: string | null; role: AppRole | null }) {
  const first = name?.trim().split(/\s+/)[0];
  return (
    <header className="space-y-1">
      <p className="theme-text-primary text-lg font-semibold">{first ? `Welcome back, ${first}` : "Welcome back"}</p>
      {role ? (
        <p className="theme-text-muted text-sm">
          Signed in as <span className="theme-text-secondary font-medium">{getRoleDisplayName(role)}</span>.
        </p>
      ) : null}
    </header>
  );
}

function HomeRow({ children, split }: { children: ReactNode; split?: "even" | "lead" }) {
  return (
    <div
      className={cn(
        "grid grid-cols-[minmax(0,1fr)] gap-x-12 gap-y-10",
        split === "lead" && "lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]",
        split === "even" && "lg:grid-cols-2",
        !split && "max-w-3xl",
      )}
    >
      {children}
    </div>
  );
}

export function HomeTab({ role, profileKey }: HomeTabProps) {
  const session = useSession();
  const sets = homeCardSetsFor(role);
  const locales = approvedGlossaryLocales({ role, glossaryLocales: session.data?.user?.glossaryLocales });
  let order = 0;
  const next = (steps = 1) => {
    const delay = STAGGER * order;
    order += steps;
    return delay;
  };

  return (
    <section aria-label="Your work" className="mt-6 space-y-10 sm:space-y-12">
      <HomeIntro name={session.data?.user?.name ?? null} role={sets.length > 0 ? role : null} />
      {sets.length === 0 ? (
        <StateCard
          tone="neutral"
          icon="lucide:house"
          title="Nothing to show yet"
          description="Your account has no editing role. Ask an admin if you need one."
          compact
        />
      ) : null}
      {sets.includes("admin") ? (
        <HomeRow split="lead">
          <AdminWaitingCard delay={next()} />
          <RecentInvitesCard delay={next()} />
        </HomeRow>
      ) : null}
      {sets.includes("editor") ? <EditorWorkCards role={role} delay={next(2)} /> : null}
      {sets.includes("translator") ? (
        <HomeRow>
          <TranslatorInboxCard locales={locales} delay={next()} />
        </HomeRow>
      ) : null}
      {sets.includes("contributor") ? (
        <HomeRow split="even">
          <ContributorProfileCard profileKey={profileKey} delay={next()} />
          <ContributorReportsCard delay={next()} />
        </HomeRow>
      ) : null}
    </section>
  );
}
