import "server-only";

import { createHash } from "node:crypto";

import { getPostgresClient } from "@server/postgres/runtime/backend";
import { resolveSessionRole, roleMeetsFloor } from "@/lib/auth/roles";
import { unlessCreditsUnavailable } from "./reviewerCredits";

export type ActorViewer = { role: string; email?: string | null };

export type ActorLabel = (actor: string | null | undefined) => string | null;

const ROLE_WORD: Readonly<Record<string, string>> = {
  admin: "Admin",
  editor_translator: "Translator",
  translator: "Translator",
  editor: "Editor",
  contributor: "Proofreader",
  proofreader: "Proofreader",
  viewer: "Member",
};

const FORMER_MEMBER = "Former member";

type MemberRow = { email: string; id: string; role: string; display_name: string | null; locales: string[] | null };

const looksLikeEmail = (value: string) => value.includes("@");

export function canSeeActorEmails(viewer: ActorViewer): boolean {
  return roleMeetsFloor(resolveSessionRole({ role: viewer.role }), "admin");
}

export function memberLabel(row: Pick<MemberRow, "id" | "role" | "display_name" | "locales"> | undefined, locale: string): string {
  if (!row) return FORMER_MEMBER;
  if (row.display_name && (row.locales ?? []).includes(locale)) return row.display_name;
  const tag = createHash("sha256").update(row.id).digest("hex").slice(0, 4);
  return `${ROLE_WORD[row.role] ?? "Member"} ${tag}`;
}

const MEMBERS_WITH_CREDIT = `SELECT lower(m."email") AS "email", m."_id" AS "id", m."role", c."display_name", c."locales"
  FROM "memberships" m LEFT JOIN "translationCreditNames" c ON c."membership_id" = m."_id"
  WHERE lower(m."email") = ANY($1::text[])`;

const MEMBERS_ONLY = `SELECT lower("email") AS "email", "_id" AS "id", "role", NULL AS "display_name", NULL AS "locales"
  FROM "memberships" WHERE lower("email") = ANY($1::text[])`;

async function readMembers(emails: readonly string[]): Promise<MemberRow[]> {
  const client = getPostgresClient();
  const credited = await unlessCreditsUnavailable<MemberRow[] | null>("history actor names", () => client.sql<MemberRow>(MEMBERS_WITH_CREDIT, [emails]), null);
  return credited ?? client.sql<MemberRow>(MEMBERS_ONLY, [emails]);
}

export async function actorLabeler(locale: string, viewer: ActorViewer, actors: Iterable<string | null | undefined>): Promise<ActorLabel> {
  if (canSeeActorEmails(viewer)) return (actor) => actor ?? null;
  const own = viewer.email?.toLowerCase() ?? null;
  const emails = [...new Set([...actors].filter((actor): actor is string => typeof actor === "string" && looksLikeEmail(actor)).map((actor) => actor.toLowerCase()))].filter((email) => email !== own);
  const members = emails.length ? await readMembers(emails) : [];
  const byEmail = new Map(members.map((row) => [row.email, row]));
  return (actor) => {
    if (actor === null || actor === undefined) return null;
    if (!looksLikeEmail(actor)) return actor;
    const email = actor.toLowerCase();
    if (own && email === own) return "You";
    return memberLabel(byEmail.get(email), locale);
  };
}

export function viewerOf(auth: { role: string; session: { user: { email?: string | null } } }): ActorViewer {
  return { role: auth.role, email: auth.session.user.email ?? null };
}

export async function withActorLabels<T extends { actor: string }>(locale: string, viewer: ActorViewer, entries: readonly T[]): Promise<T[]> {
  const label = await actorLabeler(locale, viewer, entries.map((entry) => entry.actor));
  return entries.map((entry) => ({ ...entry, actor: label(entry.actor) ?? entry.actor }));
}

type LabeledPage = { lock: { lockedBy: string | null }; history: readonly { actor: string }[] };

export async function labelPageReview<T extends LabeledPage>(locale: string, viewer: ActorViewer, page: T): Promise<T> {
  const label = await actorLabeler(locale, viewer, [page.lock.lockedBy, ...page.history.map((entry) => entry.actor)]);
  return {
    ...page,
    lock: { ...page.lock, lockedBy: label(page.lock.lockedBy) },
    history: page.history.map((entry) => ({ ...entry, actor: label(entry.actor) ?? entry.actor })),
  };
}

export async function labelLock<T extends { lockedBy: string | null }>(locale: string, viewer: ActorViewer, lock: T): Promise<T> {
  const label = await actorLabeler(locale, viewer, [lock.lockedBy]);
  return { ...lock, lockedBy: label(lock.lockedBy) };
}
