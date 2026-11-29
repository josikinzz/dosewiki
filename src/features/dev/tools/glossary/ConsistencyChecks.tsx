"use client";

import { useCallback, useEffect, useId, useState } from "react";

import { Icon } from "@/components/common/Icon";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { EditorCheckbox, EditorField, EditorSelect, EditorStatusPill, LoadErrorState, Notice, type NoticeMessage } from "@/features/dev/components";
import type { CostEstimate } from "../../../../../lib/translation/checkEstimate";
import { formatUsd } from "../../../../../scripts/translation/model-pricing.mjs";
import type {
  ApplyEstimate,
  ApplyOutcome,
  CheckFindingView,
  CheckFindingsResponse,
  CheckGroup,
  CheckRun,
  CheckRunsResponse,
  CheckScope,
  ModelCheckEstimate,
} from "../../../../../lib/translation/consistencyCheckTypes";
import type { TranslationRecordKind } from "../../../../../lib/translation/liveTranslation";
import {
  CHECK_RECORD_KINDS,
  newStyleCheckId,
  STYLE_CHECK_KIND_LABEL,
  STYLE_CHECK_KINDS,
  STYLE_CHECK_TAKES_WORDS,
  STYLE_CHECK_WILDCARD,
  type StyleCheck,
  type StyleCheckKind,
} from "../../../../../lib/translation/styleChecks";
import { describeWriteRefusal } from "./glossaryModel";
import { translationRequest } from "./TranslationHistory";
import { RowSkeletons, When } from "./workbenchParts";

const ENDPOINT = "/api/dev/translation-checks";

const KIND_LABEL: Record<TranslationRecordKind, string> = {
  article: "Substance articles", effect: "Effects", report: "Trip reports", library: "Library articles", replication: "Replications", profile: "Contributor profiles",
};

const plural = (count: number, one: string, many = `${one}s`) => `${count.toLocaleString()} ${count === 1 ? one : many}`;

function scopeText(scope: CheckScope): string {
  if (scope.kind === "all") return "the whole language";
  if (scope.kind === "kind") return KIND_LABEL[scope.recordKind].toLowerCase();
  return `${scope.recordKind} ${scope.slug}`;
}

function costLine(estimate: CostEstimate): string {
  return `about ${formatUsd(estimate.usd)} (${(estimate.promptTokens + estimate.completionTokens).toLocaleString()} tokens in ${plural(estimate.requests, "request")}, ${estimate.model}, prices checked ${estimate.pricesCheckedOn})`;
}

function ScopePicker({ value, onChange, disabled }: { value: CheckScope | null; onChange: (scope: CheckScope | null) => void; disabled: boolean }) {
  const id = useId();
  const [choice, setChoice] = useState<CheckScope["kind"]>(value?.kind ?? "all");
  const [recordKind, setRecordKind] = useState<TranslationRecordKind>(value && value.kind !== "all" ? value.recordKind : "article");
  const [slug, setSlug] = useState(value?.kind === "record" ? value.slug : "");
  const emit = (next: { choice?: CheckScope["kind"]; recordKind?: TranslationRecordKind; slug?: string }) => {
    const c = next.choice ?? choice, k = next.recordKind ?? recordKind, s = (next.slug ?? slug).trim();
    onChange(c === "all" ? { kind: "all" } : c === "kind" ? { kind: "kind", recordKind: k } : s ? { kind: "record", recordKind: k, slug: s } : null);
  };
  return (
    <div className="flex flex-wrap items-end gap-2">
      <EditorField htmlFor={`${id}-scope`} label="Check">
        <EditorSelect id={`${id}-scope`} selectSize="sm" value={choice} disabled={disabled}
          options={[{ value: "all", label: "The whole language" }, { value: "kind", label: "One kind of page" }, { value: "record", label: "One page" }]}
          onChange={(event) => { const next = event.target.value as CheckScope["kind"]; setChoice(next); emit({ choice: next }); }} />
      </EditorField>
      {choice !== "all" ? (
        <EditorField htmlFor={`${id}-kind`} label="Kind of page">
          <EditorSelect id={`${id}-kind`} selectSize="sm" value={recordKind} disabled={disabled}
            options={CHECK_RECORD_KINDS.map((kind) => ({ value: kind, label: KIND_LABEL[kind] }))}
            onChange={(event) => { const next = event.target.value as TranslationRecordKind; setRecordKind(next); emit({ recordKind: next }); }} />
        </EditorField>
      ) : null}
      {choice === "record" ? (
        <EditorField htmlFor={`${id}-slug`} label="Page slug">
          <Input id={`${id}-slug`} value={slug} disabled={disabled} placeholder="lsd" onChange={(event) => { setSlug(event.target.value); emit({ slug: event.target.value }); }} />
        </EditorField>
      ) : null}
    </div>
  );
}

const RUN_TONE: Record<CheckRun["status"], "info" | "success" | "warning" | "danger" | "neutral"> = {
  queued: "info", running: "info", done: "success", cancelled: "neutral", failed: "danger", stopped: "warning",
};

const STOP_LABEL: Record<NonNullable<CheckRun["stopReason"]>, string> = {
  credits: "stopped: out of credits", "rate-limited": "stopped: rate limited", ceiling: "stopped: spend ceiling",
};

function RunRow({ run, busy, onCancel }: { run: CheckRun; busy: boolean; onCancel: (run: CheckRun) => void }) {
  const active = run.status === "queued" || run.status === "running";
  const percent = run.total ? Math.min(100, Math.round((run.processed / run.total) * 100)) : 0;
  const unit = run.check === "model" ? "pages" : "steps";
  return (
    <li className="space-y-1.5 py-2.5 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <EditorStatusPill tone={RUN_TONE[run.status]} inline loading={run.status === "running"}>{run.status === "cancelled" && run.cancelledBy === "superseded" ? "replaced by a newer check" : run.status === "stopped" && run.stopReason ? STOP_LABEL[run.stopReason] : run.status}</EditorStatusPill>
        <span className="theme-text-primary font-medium">{run.check === "model" ? "Model fluency check" : "Mechanical check"}</span>
        <span className="theme-text-muted">of {scopeText(run.scope)}</span>
        <span className="theme-text-faint text-xs">{run.trigger === "style-guide-approval" ? "after a style guide approval" : `started by ${run.requestedBy}`}, <When at={run.requestedAt} withTime /></span>
      </div>
      {active || run.total ? (
        <div className="space-y-1">
          <div className="h-1.5 w-full max-w-md overflow-hidden rounded-full bg-[var(--editor-panel-bg-subtle)]" role="progressbar" aria-label="Check progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}>
            <div className="h-full bg-[var(--theme-accent)]" style={{ width: `${percent}%` }} />
          </div>
          <p className="theme-text-muted text-xs tabular-nums">
            {run.total ? `${run.processed.toLocaleString()} of ${run.total.toLocaleString()} ${unit}` : "Waiting for the worker"} · {plural(run.checked, "paragraph")} checked · {plural(run.found, "finding")}
            {run.usage ? ` · ${(run.usage.prompt + run.usage.completion).toLocaleString()} tokens used` : ""}
            {run.estimate ? ` · estimated ${formatUsd(run.estimate.usd)}` : ""}
            {run.skipped ? ` · ${plural(run.skipped, "page")} skipped after timing out` : ""}
          </p>
        </div>
      ) : null}
      {run.error ? <p className="theme-text-secondary text-xs">{run.status === "failed" ? "Failed" : "Stopped"}: {run.error}</p> : null}
      {active ? <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => onCancel(run)}>Cancel</Button> : null}
    </li>
  );
}

export function ConsistencyRuns({ locale }: { locale: string }) {
  const [data, setData] = useState<CheckRunsResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [scope, setScope] = useState<CheckScope | null>({ kind: "all" });
  const [estimate, setEstimate] = useState<ModelCheckEstimate | null>(null);
  const [overrideOffered, setOverrideOffered] = useState(false);
  const [override, setOverride] = useState(false);
  const overrideId = useId();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<NoticeMessage | null>(null);
  const showEstimate = (next: ModelCheckEstimate | null) => {
    setEstimate(next);
    setOverrideOffered(false);
    setOverride(false);
  };

  const load = useCallback(async () => {
    try {
      setData(await translationRequest<CheckRunsResponse>(`${ENDPOINT}?${new URLSearchParams({ locale })}`));
      setError(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to read the consistency checks.");
    }
  }, [locale]);
  useEffect(() => { void load(); }, [load]);
  const active = data?.runs.some((run) => run.status === "queued" || run.status === "running") ?? false;
  useEffect(() => {
    if (!active) return;
    const timer = window.setInterval(() => void load(), 4000);
    return () => window.clearInterval(timer);
  }, [active, load]);

  const act = async (body: Record<string, unknown>, done: (result: Record<string, unknown>) => string | null) => {
    setBusy(true);
    setNotice(null);
    try {
      const result = await translationRequest<Record<string, unknown>>(ENDPOINT, { locale, ...body });
      const message = done(result);
      if (message) setNotice({ tone: "success", message });
      await load();
    } catch (cause) {
      const payload = (cause as { payload?: { estimate?: ModelCheckEstimate; code?: string; canOverride?: boolean } }).payload;
      if (payload?.estimate) showEstimate(payload.estimate);
      if (payload?.code === "TRANSLATION_BALANCE_LOW") setOverrideOffered(payload.canOverride === true);
      setNotice({ tone: "danger", message: describeWriteRefusal(cause, "That did not go through.").message });
    } finally {
      setBusy(false);
    }
  };

  if (!data) return error ? <LoadErrorState what="the consistency checks" message={error} onRetry={() => void load()} /> : <RowSkeletons rows={2} label="the consistency checks" />;
  return (
    <section aria-label="Consistency checks" className="space-y-4">
      <div className="space-y-1">
        <h4 className="theme-text-primary font-medium">Consistency checks</h4>
        <p className="theme-text-secondary max-w-prose text-sm">
          A check reads the stored translations and lists the paragraphs that break the approved guide in Waiting, one entry per check. It never changes what readers see. Each approval of the guide starts a mechanical check of the whole language.
        </p>
      </div>
      <ScopePicker value={scope} disabled={busy} onChange={(next) => { setScope(next); showEstimate(null); }} />
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" size="sm" variant="outline" disabled={busy || !scope || data.rules === 0}
          onClick={() => scope && void act({ action: "start-mechanical", scope }, () => `Mechanical check of ${scopeText(scope)} queued. It costs nothing and usually finishes within a few minutes.`)}>
          <Icon icon="lucide:list-checks" size={14} />Run mechanical check
        </Button>
        <Button type="button" size="sm" variant="ghost" disabled={busy || !scope}
          onClick={() => scope && void act({ action: "estimate-model", scope }, (result) => { showEstimate(result.estimate as ModelCheckEstimate); return null; })}>
          <Icon icon="lucide:sparkles" size={14} />Estimate a model fluency check
        </Button>
      </div>
      {data.rules === 0 ? <p className="theme-text-muted text-xs">No mechanical check is switched on. Switch one on above, then save and approve the guide.</p> : null}
      {estimate && scope ? (
        <div role="status" className="space-y-2 rounded-card border border-[color:var(--editor-panel-border)] p-3 text-sm">
          <p className="theme-text-primary">
            The model would read {plural(estimate.paragraphs, "machine paragraph")} on {plural(estimate.pages, "page")} in {scopeText(scope)}: {costLine(estimate)}.
          </p>
          {estimate.resume ? <p className="theme-text-secondary text-xs">Resumes the stopped check: {plural(estimate.resume.reviewed, "page")} already reviewed are not sent again.</p> : null}
          <p className="theme-text-muted text-xs">
            Approved paragraphs are not sent. Suggestions arrive in Waiting as drafts; nothing is applied. The run stops by itself if it passes {plural(estimate.ceiling.requests, "request")}{estimate.ceiling.usd !== null ? ` or ${formatUsd(estimate.ceiling.usd)}` : ""}, and the page list is fixed when you start it.
          </p>
          {overrideOffered ? (
            <label htmlFor={overrideId} className="theme-text-secondary flex items-start gap-2 text-xs">
              <input id={overrideId} type="checkbox" className="mt-0.5" checked={override} disabled={busy} onChange={(event) => setOverride(event.target.checked)} />
              <span>Start anyway. I have checked the balance with the provider.</span>
            </label>
          ) : null}
          <div className="flex flex-wrap gap-2">
            <Button type="button" size="sm" variant="accent" disabled={busy || estimate.paragraphs === 0 || (overrideOffered && !override)}
              onClick={() => void act({ action: "start-model", scope, confirm: estimate.digest, ...(override ? { allowLowBalance: true } : {}) }, (result) => { showEstimate(null); return result.overridden ? "Model fluency check queued with the balance override." : "Model fluency check queued."; })}>
              {overrideOffered ? "Start with override" : "Start the model check"}
            </Button>
            <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => showEstimate(null)}>Not now</Button>
          </div>
        </div>
      ) : null}
      <div aria-live="polite" className="empty:hidden">{notice ? <Notice {...notice} placement="inline" dismiss={() => setNotice(null)} /> : null}</div>
      {data.runs.length ? (
        <ol className="theme-dev-link-list" aria-label="Recent check runs">
          {data.runs.map((run) => <RunRow key={run.id} run={run} busy={busy} onCancel={(target) => void act({ action: "cancel", runId: target.id }, () => "Cancelled. Findings already written stay in Waiting.")} />)}
        </ol>
      ) : <p className="theme-text-muted text-sm">No check has run yet for this language.</p>}
    </section>
  );
}

function FindingRow({ finding, locale, selected, busy, onSelect, onApply, onDismiss }: {
  finding: CheckFindingView;
  locale: string;
  selected: boolean;
  busy: boolean;
  onSelect: (on: boolean) => void;
  onApply: () => void;
  onDismiss: () => void;
}) {
  return (
    <li className="space-y-2 py-3 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        {finding.action === "apply" ? <EditorCheckbox aria-label="Select this paragraph" checked={selected} disabled={busy} onChange={(event) => onSelect(event.target.checked)} /> : null}
        <EditorStatusPill tone={finding.layer === "approved" ? "success" : "neutral"} inline>{finding.layer === "approved" ? "Approved wording" : "Machine wording"}</EditorStatusPill>
        {finding.safety ? <EditorStatusPill tone="danger" inline>Safety section{finding.section ? `: ${finding.section.replace(/_/g, " ")}` : ""}</EditorStatusPill> : null}
        {finding.reopened ? <EditorStatusPill tone="warning" inline>Retranslation did not fix this</EditorStatusPill> : null}
        {finding.locked ? <EditorStatusPill tone="warning" inline>Locked page</EditorStatusPill> : null}
        {!finding.current ? <EditorStatusPill tone="warning" inline>Changed since the check</EditorStatusPill> : null}
        <span className="theme-text-faint text-xs">{finding.where}</span>
      </div>
      <p lang="en" className="theme-text-secondary whitespace-pre-wrap break-words">{finding.english}</p>
      <p lang={locale} dir="auto" className="theme-text-primary whitespace-pre-wrap break-words">{finding.target}</p>
      <p className="theme-text-muted break-words text-xs">{finding.message}</p>
      {finding.fixed ? (
        <p className="break-words text-xs"><span className="theme-text-faint">Suggested: </span><span lang={locale} dir="auto" className="theme-text-secondary">{finding.fixed}</span></p>
      ) : null}
      {finding.why ? <p className="theme-text-faint text-xs">{finding.why}</p> : null}
      <div className="flex flex-wrap gap-2">
        {finding.action === "apply" ? <Button type="button" size="sm" variant="outline" disabled={busy} onClick={onApply}>Retranslate</Button> : null}
        {finding.href ? <Button asChild size="sm" variant="ghost"><a href={finding.href}>Open in the reader</a></Button> : null}
        <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={onDismiss}>Dismiss</Button>
      </div>
    </li>
  );
}

export function CheckGroupDetail({ group, locale }: { group: CheckGroup; locale: string }) {
  const [page, setPage] = useState<CheckFindingsResponse | null>(null);
  const [offset, setOffset] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<ReadonlySet<string>>(() => new Set());
  const [plan, setPlan] = useState<{ body: Record<string, unknown>; estimate: ApplyEstimate } | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<NoticeMessage | null>(null);
  const [expanded, setExpanded] = useState(false);

  const load = useCallback(async (at: number) => {
    try {
      setPage(await translationRequest<CheckFindingsResponse>(`${ENDPOINT}?${new URLSearchParams({ locale, rule: group.ruleId, offset: String(at) })}`));
      setOffset(at);
      setError(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to read these findings.");
    }
  }, [group.ruleId, locale]);
  useEffect(() => {
    setPage(null);
    setSelected(new Set());
    setPlan(null);
    setExpanded(false);
  }, [group.ruleId]);
  useEffect(() => { if (expanded) void load(0); }, [expanded, load]);

  const request = async <T,>(body: Record<string, unknown>): Promise<T | null> => {
    setBusy(true);
    setNotice(null);
    try {
      return await translationRequest<T>(ENDPOINT, { locale, ...body });
    } catch (cause) {
      setNotice({ tone: "danger", message: describeWriteRefusal(cause, "That did not go through.").message });
      return null;
    } finally {
      setBusy(false);
    }
  };
  const estimate = async (body: Record<string, unknown>) => {
    const result = await request<{ plan: ApplyEstimate }>({ action: "estimate-apply", ...body });
    if (result) setPlan({ body, estimate: result.plan });
  };
  const apply = async () => {
    if (!plan) return;
    const result = await request<{ outcome: ApplyOutcome }>({ action: "apply", ...plan.body, confirm: plan.estimate.digest });
    if (!result) return;
    setPlan(null);
    setSelected(new Set());
    setNotice({ tone: "success", message: `Queued ${plural(result.outcome.paragraphs, "paragraph")} on ${plural(result.outcome.pages, "page")} for retranslation under the current guide and glossary. Readers keep the current wording until the new one is stored.` });
    await load(offset);
  };
  const dismiss = async (keys: string[]) => {
    const result = await request<{ dismissed: number }>({ action: "dismiss", keys });
    if (!result) return;
    setSelected(new Set());
    setNotice({ tone: "success", message: `Dismissed ${plural(result.dismissed, "finding")}. It stays dismissed until the check or the wording changes.` });
    await load(offset);
  };

  const applicable = page?.items.filter((item) => item.action === "apply") ?? [];
  return (
    <div className="space-y-4 px-4 py-5 text-sm sm:px-5">
      <dl className="grid gap-x-6 gap-y-3 md:grid-cols-2">
        <div className="space-y-1">
          <dt className="type-meta-label theme-text-muted">Check</dt>
          <dd className="theme-text-primary">{group.label}</dd>
          <dd className="theme-text-faint text-xs">{STYLE_CHECK_KIND_LABEL[group.kind]}{group.rule ? ` · style guide rule ${group.rule}` : ""}</dd>
        </div>
        <div className="space-y-1">
          <dt className="type-meta-label theme-text-muted">Found</dt>
          <dd className="theme-text-primary tabular-nums">{plural(group.count, "paragraph")}: {group.machine.toLocaleString()} machine, {group.approved.toLocaleString()} approved</dd>
          {group.safety ? <dd className="theme-text-secondary text-xs tabular-nums">{plural(group.safety, "paragraph")} in dosage, duration, interaction, harm or legality sections, listed first</dd> : null}
          {group.reopened ? <dd className="theme-text-secondary text-xs tabular-nums">{plural(group.reopened, "paragraph")} still wrong after retranslation; edit these by hand</dd> : null}
          {group.checkedAt ? <dd className="theme-text-faint text-xs">Last full check <When at={group.checkedAt} withTime /></dd> : null}
        </div>
      </dl>
      {!expanded ? (
        <div className="space-y-3">
          <ul className="theme-dev-link-list" aria-label="Sample">
            {group.sample.map((item) => (
              <li key={item.key} className="space-y-1 py-2">
                <p lang="en" className="theme-text-secondary line-clamp-2 break-words">{item.english}</p>
                <p lang={locale} dir="auto" className="theme-text-primary line-clamp-2 break-words">{item.target}</p>
                <p className="theme-text-muted text-xs">{item.safety ? `Safety section${item.section ? ` (${item.section.replace(/_/g, " ")})` : ""} · ` : ""}{item.reopened ? "Retranslation did not fix this · " : ""}{item.message}</p>
              </li>
            ))}
          </ul>
          <Button type="button" size="sm" variant="outline" onClick={() => setExpanded(true)}>Show all {plural(group.count, "paragraph")}</Button>
        </div>
      ) : error ? <LoadErrorState what="these findings" message={error} onRetry={() => void load(offset)} />
        : !page ? <RowSkeletons rows={3} label="these findings" /> : (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <Button type="button" size="sm" variant="outline" disabled={busy || selected.size === 0} onClick={() => void estimate({ keys: [...selected] })}>Retranslate selected ({selected.size})</Button>
              <Button type="button" size="sm" variant="ghost" disabled={busy || applicable.length === 0}
                onClick={() => setSelected(selected.size === applicable.length ? new Set() : new Set(applicable.map((item) => item.key)))}>
                {selected.size === applicable.length && applicable.length ? "Clear the selection" : `Select every machine paragraph here (${applicable.length})`}
              </Button>
              {group.machine ? <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => void estimate({ ruleId: group.ruleId })}>Retranslate every machine paragraph in this check</Button> : null}
              <Button type="button" size="sm" variant="ghost" disabled={busy || selected.size === 0} onClick={() => void dismiss([...selected])}>Dismiss selected</Button>
            </div>
            {plan ? (
              <div role="status" className="space-y-2 rounded-card border border-[color:var(--editor-panel-border)] p-3">
                <p className="theme-text-primary">
                  {plan.estimate.paragraphs
                    ? `Retranslates ${plural(plan.estimate.paragraphs, "paragraph")} on ${plural(plan.estimate.pages, "page")}: ${costLine(plan.estimate.estimate)}.`
                    : "Nothing in this selection can be retranslated."}
                </p>
                {plan.estimate.refused.length ? <p className="theme-text-muted text-xs">{plural(plan.estimate.refused.length, "finding")} left as suggestions: {[...new Set(plan.estimate.refused.map((item) => item.why))].join(" ")}</p> : null}
                <div className="flex flex-wrap gap-2">
                  {plan.estimate.paragraphs ? <Button type="button" size="sm" variant="accent" disabled={busy} onClick={() => void apply()}>Retranslate {plural(plan.estimate.paragraphs, "paragraph")}</Button> : null}
                  <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => setPlan(null)}>Cancel</Button>
                </div>
              </div>
            ) : null}
            <div aria-live="polite" className="empty:hidden">{notice ? <Notice {...notice} placement="inline" dismiss={() => setNotice(null)} /> : null}</div>
            {page.items.length === 0 ? <p className="theme-text-muted">Nothing left in this check.</p> : (
              <ol className="theme-dev-link-list" aria-label="Paragraphs this check flagged">
                {page.items.map((finding) => (
                  <FindingRow key={finding.key} finding={finding} locale={locale} busy={busy} selected={selected.has(finding.key)}
                    onSelect={(on) => setSelected((prev) => { const next = new Set(prev); if (on) next.add(finding.key); else next.delete(finding.key); return next; })}
                    onApply={() => void estimate({ keys: [finding.key] })}
                    onDismiss={() => void dismiss([finding.key])} />
                ))}
              </ol>
            )}
            {page.total > page.pageSize ? (
              <nav className="flex flex-wrap items-center gap-2" aria-label="Finding pages">
                <span className="theme-text-muted text-xs tabular-nums">{offset + 1} to {Math.min(offset + page.pageSize, page.total)} of {page.total.toLocaleString()}</span>
                <Button size="sm" variant="outline" disabled={busy || offset === 0} onClick={() => void load(offset - page.pageSize)}>Previous</Button>
                <Button size="sm" variant="outline" disabled={busy || offset + page.pageSize >= page.total} onClick={() => void load(offset + page.pageSize)}>Next</Button>
              </nav>
            ) : null}
          </div>
        )}
    </div>
  );
}

const splitWords = (text: string) => text.split(/[\n,，、]/).map((word) => word.trim()).filter(Boolean);

function CheckEditorRow({ check, index, rules, disabled, onChange, onRemove }: {
  check: StyleCheck;
  index: number;
  rules: number;
  disabled: boolean;
  onChange: (check: StyleCheck) => void;
  onRemove: () => void;
}) {
  const id = useId();
  const words = STYLE_CHECK_TAKES_WORDS.has(check.kind);
  return (
    <li className="space-y-2 py-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <EditorCheckbox label={<span className="theme-text-primary text-sm font-medium">{STYLE_CHECK_KIND_LABEL[check.kind]}</span>} checked={!check.off} disabled={disabled}
          onChange={(event) => onChange({ ...check, off: event.target.checked ? undefined : true })} />
        <Button type="button" size="sm" variant="ghost" disabled={disabled} aria-label={`Remove check ${index + 1}`} onClick={onRemove}>
          <Icon icon="lucide:trash-2" size={14} /><span className="hidden sm:inline">Remove</span>
        </Button>
      </div>
      <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_7rem]">
        <EditorField htmlFor={`${id}-label`} label="What it looks for">
          <Input id={`${id}-label`} value={check.label} disabled={disabled} maxLength={200} onChange={(event) => onChange({ ...check, label: event.target.value })} />
        </EditorField>
        <EditorField htmlFor={`${id}-rule`} label="Rule number">
          <Input id={`${id}-rule`} inputMode="numeric" value={check.rule ?? ""} disabled={disabled}
            onChange={(event) => { const value = Number(event.target.value); onChange({ ...check, rule: Number.isInteger(value) && value >= 1 && value <= rules ? value : undefined }); }} />
        </EditorField>
      </div>
      {words ? (
        <div className="grid gap-2 sm:grid-cols-2">
          <EditorField htmlFor={`${id}-words`} label={check.kind === "banned" ? "Wording to avoid" : "Wording to expect, any of"} description={`Separate with commas. ${STYLE_CHECK_WILDCARD} matches a few characters.`}>
            <Input id={`${id}-words`} lang="zh" value={(check.words ?? []).join(", ")} disabled={disabled} onChange={(event) => onChange({ ...check, words: splitWords(event.target.value) })} />
          </EditorField>
          <EditorField htmlFor={`${id}-source`} label={check.kind === "banned" ? "Unless the English contains" : "When the English contains"} description="Separate with commas. Any part of a word matches.">
            <Input id={`${id}-source`} lang="en" value={(check.source ?? []).join(", ")} disabled={disabled}
              onChange={(event) => { const source = splitWords(event.target.value); onChange({ ...check, source: source.length ? source : undefined }); }} />
          </EditorField>
        </div>
      ) : null}
      <fieldset className="flex flex-wrap items-center gap-x-4 gap-y-1">
        <legend className="theme-text-muted mb-1 text-xs">Kinds of page (none ticked means every kind)</legend>
        {CHECK_RECORD_KINDS.map((kind) => (
          <EditorCheckbox key={kind} label={<span className="text-xs">{KIND_LABEL[kind]}</span>} checked={check.kinds?.includes(kind) ?? false} disabled={disabled}
            onChange={(event) => {
              const kinds = CHECK_RECORD_KINDS.filter((candidate) => (candidate === kind ? event.target.checked : check.kinds?.includes(candidate)));
              onChange({ ...check, kinds: kinds.length && kinds.length < CHECK_RECORD_KINDS.length ? kinds : undefined });
            }} />
        ))}
      </fieldset>
    </li>
  );
}

export function StyleChecksEditor({ checks, defaults, rules, disabled, onChange }: {
  checks: StyleCheck[];
  defaults: boolean;
  rules: number;
  disabled: boolean;
  onChange: (checks: StyleCheck[]) => void;
}) {
  const id = useId();
  const [adding, setAdding] = useState<StyleCheckKind>("banned");
  return (
    <div className="space-y-3">
      <h4 className="theme-text-primary flex items-baseline gap-2 font-medium">Mechanical checks <span className="theme-text-muted text-sm font-normal tabular-nums">{checks.filter((check) => !check.off).length} on</span></h4>
      <p className="theme-text-secondary text-sm">
        Rules a program can check without the model, at no cost. They are not sent to the translation model; the rules above still are.
        {defaults ? " These are the suggested checks for this language, read from the rules above. Saving the guide keeps them as they are shown here." : ""}
      </p>
      <ol className="theme-dev-link-list">
        {checks.map((check, index) => (
          <CheckEditorRow key={check.id} check={check} index={index} rules={rules} disabled={disabled}
            onChange={(next) => onChange(checks.map((other, at) => (at === index ? next : other)))}
            onRemove={() => onChange(checks.filter((_, at) => at !== index))} />
        ))}
      </ol>
      <div className="flex flex-wrap items-end gap-2">
        <EditorField htmlFor={`${id}-kind`} label="Add a check">
          <EditorSelect id={`${id}-kind`} selectSize="sm" value={adding} disabled={disabled}
            options={STYLE_CHECK_KINDS.map((kind) => ({ value: kind, label: STYLE_CHECK_KIND_LABEL[kind] }))}
            onChange={(event) => setAdding(event.target.value as StyleCheckKind)} />
        </EditorField>
        <Button type="button" size="sm" variant="outline" disabled={disabled}
          onClick={() => onChange([...checks, {
            id: newStyleCheckId(adding, checks.map((check) => check.id)), kind: adding, label: STYLE_CHECK_KIND_LABEL[adding],
            ...(STYLE_CHECK_TAKES_WORDS.has(adding) ? { words: [] } : {}),
          }])}>Add check to draft</Button>
      </div>
    </div>
  );
}
