import { z } from "zod";
import { devFetch, UNREADABLE_RESPONSE } from "@/features/dev/tools/devFetch";
import { sortSubmissions } from "@/features/dev/tools/my-reports/myReportsModel";
import type { ProposalSummary } from "@/features/dev/tools/queue/queueModel";

export type MyDraft = { slug: string; title: string; updatedAt: string };

export type MyWork = { drafts: MyDraft[]; proposals: ProposalSummary[] };

export type HomeProfile = {
  displayName: string;
  bio: string;
  links: readonly unknown[];
  avatarUrl: string | null;
  storedAvatarUrl: string | null;
  avatarR2Key?: string | null;
};

function requestRecord(url: string, fallback: string) {
  return devFetch(url, {
    cache: "no-store",
    messages: { network: `Network error. ${fallback}`, failure: fallback },
  });
}

const submissionPreviews = z.array(z.object({
  id: z.string().min(1),
  title: z.string(),
  submitted_at: z.string().refine((date) => Number.isFinite(Date.parse(date))),
  status: z.enum(["new", "reviewing", "accepted", "published", "rejected"]),
}));

export async function fetchHomeReports() {
  const [history, owned] = await Promise.all([
    requestRecord("/api/dev/trip-reports/mine/submissions", "Unable to load your submissions."),
    requestRecord("/api/dev/trip-reports/mine", "Unable to load your published reports."),
  ]);
  const submissions = submissionPreviews.safeParse(history.submissions);
  if (!submissions.success || !Array.isArray(owned.reports)) throw new Error(UNREADABLE_RESPONSE);
  return { submissions: sortSubmissions(submissions.data), publishedCount: owned.reports.length };
}

export async function fetchMyWork(): Promise<MyWork> {
  const payload = await requestRecord("/api/dev/my-work", "Unable to load your drafts and proposals.");
  if (!Array.isArray(payload.drafts) || !Array.isArray(payload.proposals)) {
    throw new Error("The server returned an unreadable response.");
  }
  return { drafts: payload.drafts as MyDraft[], proposals: payload.proposals as ProposalSummary[] };
}

export async function fetchLocaleInboxTotal(locale: string): Promise<number> {
  const payload = await requestRecord(
    `/api/dev/translation-inbox?locale=${encodeURIComponent(locale)}`,
    "Unable to load this language's inbox.",
  );
  if (typeof payload.total !== "number") {
    throw new Error("The server returned an unreadable response.");
  }
  return payload.total;
}

export async function fetchOwnProfile(profileKey: string): Promise<HomeProfile> {
  const payload = await requestRecord(
    `/api/dev/contributor-profile?key=${encodeURIComponent(profileKey)}`,
    "Unable to load your profile.",
  );
  const profile = payload.profile;
  if (!profile || typeof profile !== "object") {
    throw new Error("The server returned an unreadable response.");
  }
  return profile as HomeProfile;
}
