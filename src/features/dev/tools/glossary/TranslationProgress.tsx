"use client";

import { Icon } from "@/components/common/Icon";
import { Surface } from "@/components/ui/surface";
import { Button } from "@/components/ui/button";
import { languageLabel, type GlossaryList } from "./glossaryModel";
import styles from "./TranslationProgress.module.css";

const compactTokens = new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 });
const usd = (value: number | null) => value === null ? "price unknown" : value < 1 ? `$${value.toFixed(3)}` : `$${value.toFixed(2)}`;
const spendText = (figure: { prompt: number; completion: number; costUsd: number | null }) =>
  `${compactTokens.format(figure.prompt + figure.completion)} tokens, about ${usd(figure.costUsd)}`;

type CreditStop = NonNullable<Extract<NonNullable<GlossaryList["spend"]>, { ok: true }>["creditStop"]>;

function creditStopText(stop: CreditStop): string {
  const at = new Date(stop.at).toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
  if (stop.source === "check") return `A model check of ${stop.locale} stopped at ${at}: the model provider reports insufficient credits. Add credits, then start the check again for the same scope to resume.`;
  const who = stop.source === "operator" ? "The operator run loop" : `The ${stop.mode} worker`;
  return `${who} stopped at ${at}: the model provider reports insufficient credits. Its jobs were left queued with no attempt used; add credits and they resume on the next run.`;
}

function SpendSummary({ spend }: { spend: NonNullable<GlossaryList["spend"]> }) {
  if (!spend.ok) return <p className="text-xs text-[color:var(--theme-warning-text)]">{spend.error}</p>;
  return (
    <div className="space-y-1 text-xs tabular-nums">
      {spend.creditStop ? (
        <p role="alert" className="text-[color:var(--theme-warning-text)]">
          {creditStopText(spend.creditStop)}
        </p>
      ) : null}
      <p className="theme-text-muted">
        This run: {spend.run ? `${spendText(spend.run)} (${spend.run.segments.toLocaleString()} segments sent)` : "no spend recorded"}
        {" · "}Last 24 hours, all languages: {spendText(spend.lastDay)}
      </p>
      <p className="theme-text-faint">Estimated at {spend.model} list prices checked {spend.pricesCheckedOn}; the provider invoice is authoritative.</p>
    </div>
  );
}

export function TranslationProgress({ data, starting, error, onRefresh, onRetryExhausted, retryDisabled = false }: {
  data: GlossaryList; starting: boolean; error: string | null; onRefresh: () => void;
  onRetryExhausted?: () => void; retryDisabled?: boolean;
}) {
  const { jobs } = data;
  if (!jobs.total && !starting) return null;
  const issues = jobs.completedWithRejections + jobs.exhausted;
  const settled = Math.min(jobs.total, jobs.completed + jobs.exhausted);
  const percent = jobs.total ? Math.round(settled / jobs.total * 100) : 0;
  const remaining = Math.max(0, jobs.total - settled);
  const running = starting || jobs.active > 0;
  const incomplete = !running && remaining > 0;
  const clean = Math.max(0, jobs.completed - jobs.completedWithRejections);
  const title = starting ? "Preparing your translation" : running ? "Translation in progress" : incomplete ? "Run status uncertain" : issues ? "Translation finished with items to review" : "Latest run complete";
  const number = (value: number) => value.toLocaleString();
  return (
    <Surface variant="subtle" padding="md" className="space-y-4" aria-label={`${languageLabel(data.locale)} translation progress`}>
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0 space-y-1">
          <p className="type-meta-label theme-text-muted">Latest run</p>
          <h3 className="flex items-center gap-2 text-base font-semibold" aria-live="polite">
            <span key={running ? "working" : "finished"} className={!running && !incomplete && !issues ? styles.complete : ""}>
              <Icon icon={running ? "lucide:languages" : issues || incomplete ? "lucide:circle-alert" : "lucide:check-check"} size={20} />
            </span>{title}
          </h3>
        </div>
        <div className="shrink-0 text-right tabular-nums">
          <strong className="theme-text-primary block text-3xl leading-none">{starting ? "…" : `${percent}%`}</strong>
          {!starting ? <span className="theme-text-faint text-xs">of this run</span> : null}
        </div>
      </div>
      {!starting ? <div className="flex items-baseline justify-between gap-3 text-xs tabular-nums">
        <strong className="theme-text-primary">{number(settled)} of {number(jobs.total)} processed</strong>
        <span className="theme-text-muted">{number(remaining)} remaining</span>
      </div> : null}
      <div role="progressbar" aria-label="Pages processed" aria-valuemin={0} aria-valuemax={100} aria-valuenow={starting ? undefined : percent}
        aria-valuetext={`${number(settled)} of ${number(jobs.total)} pages processed; ${number(issues)} need attention`} className={styles.track}>
        <div className={`${styles.fill} ${running && !error ? styles.moving : ""}`} style={{ width: starting ? "12%" : `${jobs.total ? clean / jobs.total * 100 : 0}%` }} />
        <div className={styles.attention} style={{ width: `${jobs.total ? issues / jobs.total * 100 : 0}%` }} />
      </div>
      <div className="grid grid-cols-3 gap-3 text-sm tabular-nums">
        <div><strong className="theme-accent-emphasis">{number(clean)}</strong><p className="theme-text-faint text-xs">Clean</p></div>
        <div><strong>{number(remaining)}</strong><p className="theme-text-faint text-xs">Remaining</p></div>
        <div><strong className={issues ? "text-[color:var(--theme-warning-text)]" : undefined}>{number(issues)}</strong><p className="theme-text-faint text-xs">Need attention</p></div>
      </div>
      <p className="theme-text-muted text-xs">
        {starting ? "Gathering public pages and saving the run. This may take a moment." : running
          ? `${number(jobs.inFlight ?? 0)} pages being worked on${jobs.retrying ? ` · ${number(jobs.retrying)} retrying` : ""}. Progress refreshes every 5 seconds. You can close this page; translation continues on the server.`
          : incomplete ? "The latest counts show pages remaining but no active jobs. Refresh to check progress."
          : "This run is saved. This is the latest saved run, not whole-site coverage; Coverage in Articles shows the whole site."}
      </p>
      {incomplete && !error ? <Button type="button" variant="outline" size="sm" onClick={onRefresh}>Refresh progress</Button> : null}
      {data.spend ? <SpendSummary spend={data.spend} /> : null}
      <p className="theme-text-faint text-xs tabular-nums">Updated {new Date(data.generatedAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit", second: "2-digit" })}</p>
      {issues > 0 && <p className="text-xs text-[color:var(--theme-warning-text)]">{jobs.completedWithRejections > 0 ? `${jobs.completedWithRejections === 1 ? "1 page contains" : `${number(jobs.completedWithRejections)} pages contain`} segments that failed validation and retain their previous wording or fall back to English. ` : ""}{jobs.exhausted > 0 ? `${jobs.exhausted === 1 ? "1 page" : `${number(jobs.exhausted)} pages`} stopped after repeated failures. ` : ""}Saved translations are preserved. Review these results before running translation again.</p>}
      {!running && jobs.exhausted > 0 && onRetryExhausted ? <Button variant="outline" size="sm" disabled={retryDisabled} onClick={onRetryExhausted}>
        <Icon icon="lucide:rotate-ccw" size={14} />Retry {number(jobs.exhausted)} failed {jobs.exhausted === 1 ? "page" : "pages"}
      </Button> : null}
      {error && <div role="alert" className="flex flex-wrap items-center justify-between gap-2 text-xs text-[color:var(--theme-warning-text)]"><span>Progress refresh failed. Showing the last saved counts. {error}</span><Button variant="outline" size="sm" onClick={onRefresh}>Retry refresh</Button></div>}
    </Surface>
  );
}
