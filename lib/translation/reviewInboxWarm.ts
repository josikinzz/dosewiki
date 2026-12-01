import "server-only";
import { LIVE_LOCALE_CODES } from "../next/localeHostPolicy";
import { clearInboxStaleMark, inboxStaleMark } from "./inboxStaleness";
import { warmReviewInbox } from "./reviewInbox";

const TICK_BUDGET_MS = 40_000;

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

async function warmLocale(locale: string): Promise<InboxWarmLocale> {
  const started = Date.now();
  const mark = inboxStaleMark(locale);
  try {
    const outcome = await warmReviewInbox(locale, mark === undefined ? warmedStates.get(locale) : undefined);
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
  const locales: InboxWarmLocale[] = [];
  for (const locale of tickOrder()) {
    if (Date.now() - started >= TICK_BUDGET_MS) {
      locales.push({ locale, status: "skipped", scanned: false, durationMs: 0 });
      continue;
    }
    locales.push(await warmLocale(locale));
  }
  return { busy: false, durationMs: Date.now() - started, locales };
}

export function warmReviewInboxes(): Promise<InboxWarmRun> {
  if (running) return Promise.resolve({ busy: true, durationMs: 0, locales: [] });
  const run = tick().finally(() => {
    if (running === run) running = null;
  });
  running = run;
  return run;
}
