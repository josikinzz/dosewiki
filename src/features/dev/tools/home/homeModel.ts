import { canApprove, roleMeetsFloor, type AppRole } from "@/lib/auth/roles";
import type { DevRailBadge, DevRailBadgeReading } from "@/features/dev/pages/useDevRailBadges";
import { devHref } from "@/utils/devHref";
import { readerSuggestionsHref } from "@server/translation/reviewInboxTypes";

export type HomeCardSet = "admin" | "editor" | "translator" | "contributor";

export function homeCardSetsFor(role: AppRole | null): HomeCardSet[] {
  if (canApprove(role)) return ["admin", "editor"];
  const sets: HomeCardSet[] = [];
  if (roleMeetsFloor(role, "editor")) sets.push("editor");
  if (roleMeetsFloor(role, "translator")) sets.push("translator");
  if (sets.length === 0 && roleMeetsFloor(role, "contributor")) sets.push("contributor");
  return sets;
}

export type HomeCount =
  | { kind: "loading" }
  | { kind: "unknown" }
  | { kind: "known"; count: number; stale: boolean };

export function readHomeCount(reading: DevRailBadgeReading, part?: string): HomeCount {
  if (reading.count === null) return reading.failed ? { kind: "unknown" } : { kind: "loading" };
  const count = part === undefined ? reading.count : reading.parts?.[part];
  if (count === undefined) return { kind: "unknown" };
  return { kind: "known", count, stale: reading.failed };
}

export type AdminWaitingRow = { label: string; badge: DevRailBadge; part?: string; href: string };

export const ADMIN_WAITING_ROWS: readonly AdminWaitingRow[] = [
  { label: "Trip reports", badge: "trip-reports", href: devHref({ type: "dev", tab: "trip-report-submissions" }) },
  {
    label: "Article feedback",
    badge: "feedback",
    part: "article",
    href: devHref({ type: "dev", tab: "article-feedback", filter: "article" }),
  },
  {
    label: "Site feedback",
    badge: "feedback",
    part: "site",
    href: devHref({ type: "dev", tab: "article-feedback", filter: "site" }),
  },
  { label: "Glossary feedback", badge: "glossary-feedback", href: readerSuggestionsHref() },
  { label: "Citations", badge: "citations", href: devHref({ type: "dev", tab: "citation-review" }) },
  { label: "Proposals", badge: "proposals", href: devHref({ type: "dev", tab: "queue" }) },
  {
    label: "Review recommendations",
    badge: "review-recommendations",
    href: `${devHref({ type: "dev", tab: "queue" })}#recommendations`,
  },
];

export function glossaryInboxHref(locale?: string): string {
  const params = new URLSearchParams();
  if (locale) params.set("locale", locale);
  params.set("translationView", "inbox");
  return `${devHref({ type: "dev", tab: "glossary" })}?${params.toString()}`;
}

const DAY_MS = 86_400_000;

export type HomeDay = { relative: string; full: string; days: number };

export function describeDay(iso: string, now: number = Date.now()): HomeDay | null {
  const time = new Date(iso).getTime();
  if (Number.isNaN(time)) return null;
  const startOf = (value: number) => {
    const date = new Date(value);
    date.setHours(0, 0, 0, 0);
    return date.getTime();
  };
  const days = Math.round((startOf(time) - startOf(now)) / DAY_MS);
  const date = new Date(time);
  const sameYear = date.getFullYear() === new Date(now).getFullYear();
  const absolute = date.toLocaleDateString("en", { day: "numeric", month: "short", ...(sameYear ? {} : { year: "numeric" }) });
  const relative = Math.abs(days) <= 13
    ? new Intl.RelativeTimeFormat("en", { numeric: "auto" }).format(days, "day")
    : absolute;
  const full = date.toLocaleDateString("en", { weekday: "short", day: "numeric", month: "long", year: "numeric" });
  return { relative, full, days };
}

export const INVITE_CLOSING_DAYS = 2;

export const HOME_LIST_CAP = 5;

export function countNoun(count: number, singular: string, plural = `${singular}s`): string {
  return `${count} ${count === 1 ? singular : plural}`;
}
