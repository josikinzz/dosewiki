import "server-only";
import { randomUUID } from "node:crypto";
import { LIVE_LOCALE_CODES } from "../next/localeHostPolicy";
import { clearInboxStaleMark, inboxStaleMark } from "./inboxStaleness";
import { isDataWriteFreezeActive } from "../runtime/dataWriteFreeze";
import { readInboxFingerprints, warmReviewInbox, type InboxFingerprint } from "./reviewInbox";
import { acquireTranslationWorkerLease, releaseTranslationWorkerLease } from "./segmentStore";

const TICK_BUDGET_MS = 40_000;
const LEASE = "inbox-warm";
const LEASE_MS = 130_000;

export type InboxWarmLocale = {
  locale: string;
  status: "unchanged" | "rebuilt" | "skipped" | "failed";
  scanned: boolean;
  durationMs: number;
};
export type InboxWarmRun = { busy: boolean; durationMs: number; locales: InboxWarmLocale[] };

const warmedStates = new Map<string, string>();
const visitedAt = new Map<string, number>();
let running: Promise<InboxWarmRun> | null = null;

function tickOrder(): string[] {
  return [...LIVE_LOCALE_CODES].sort((a, b) =>
    Number(inboxStaleMark(b) !== undefined) - Number(inboxStaleMark(a) !== undefined) || (visitedAt.get(a) ?? 0) - (visitedAt.get(b) ?? 0),
  );
}

async function warmLocale(locale: string, preRead?: InboxFingerprint): Promise<InboxWarmLocale> {
  const started = Date.now();
  const mark = inboxStaleMark(locale);
  try {
    const outcome = await warmReviewInbox(locale, mark === undefined ? warmedStates.get(locale) : undefined, preRead);
    warmedStates.set(locale, outcome.state);
    clearInboxStaleMark(locale, mark);
    return { locale, status: outcome.rebuilt ? "rebuilt" : "unchanged", scanned: outcome.scanned, durationMs: Date.now() - started };
  } catch (error) {
    warmedStates.delete(locale);
    console.error(`Review inbox warm failed for ${locale}`, error);
    return { locale, status: "failed", scanned: false, durationMs: Date.now() - started };
  } finally {
    visitedAt.set(locale, Date.now());
  }
}

async function tick(): Promise<InboxWarmRun> {
  const started = Date.now();
  const order = tickOrder();
  let prints: Map<string, InboxFingerprint>;
  try {
    prints = await readInboxFingerprints(order);
  } catch (error) {
    console.error("Review inbox warm fingerprint failed", error);
    const now = Date.now();
    return {
      busy: false,
      durationMs: now - started,
      locales: order.map((locale) => {
        warmedStates.delete(locale);
        visitedAt.set(locale, now);
        return { locale, status: "failed", scanned: false, durationMs: 0 };
      }),
    };
  }
  const locales: InboxWarmLocale[] = [];
  for (const locale of order) {
    if (Date.now() - started >= TICK_BUDGET_MS) {
      locales.push({ locale, status: "skipped", scanned: false, durationMs: 0 });
      continue;
    }
    locales.push(await warmLocale(locale, prints.get(locale)));
  }
  return { busy: false, durationMs: Date.now() - started, locales };
}

async function leasedTick(): Promise<InboxWarmRun> {
  if (isDataWriteFreezeActive()) return tick();
  const owner = randomUUID();
  if (!(await acquireTranslationWorkerLease(LEASE, owner, LEASE_MS))) return { busy: true, durationMs: 0, locales: [] };
  try {
    return await tick();
  } finally {
    await releaseTranslationWorkerLease(LEASE, owner).catch((error) => console.error("Review inbox warm lease release failed", error));
  }
}

export function warmReviewInboxes(): Promise<InboxWarmRun> {
  if (running) return Promise.resolve({ busy: true, durationMs: 0, locales: [] });
  const run = leasedTick().finally(() => {
    if (running === run) running = null;
  });
  running = run;
  return run;
}
