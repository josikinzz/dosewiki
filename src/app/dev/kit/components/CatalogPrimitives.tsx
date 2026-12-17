"use client";

import { useEffect, useRef, useState } from "react";
import { ExpandIndicator } from "@/components/common/ExpandButton";
import { Icon } from "@/components/common/Icon";
import { Button } from "@/components/ui/button";
import { Surface } from "@/components/ui/surface";
import { cn } from "@/lib/utils";

import { storyImport } from "../registry/imports";
import { STATUS_META, type PropDoc, type StoryDef, type StoryExample } from "../registry/types";
import { KitLink } from "./KitLink";

function CopyableCode({ code, label }: { code: string; label: string }) {
  const [feedback, setFeedback] = useState("");
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setFeedback("Copied");
    } catch {
      setFeedback("Copy failed. Select the import to copy it.");
    }
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setFeedback(""), 2500);
  };

  return (
    <div className="flex min-w-0 items-center gap-2 rounded-control bg-dose-surface-muted py-1 pr-1 pl-3">
      <code className="theme-text-secondary min-w-0 flex-1 overflow-x-auto text-xs whitespace-pre select-all">
        {code}
      </code>
      <span role="status" className="theme-text-secondary text-xs">
        {feedback}
      </span>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        onClick={copy}
        aria-label={`Copy ${label} import`}
        className="w-8 shrink-0 px-0 [@media(pointer:coarse)]:w-11"
      >
        {feedback === "Copied" ? <Icon icon="lucide:check" className="text-[var(--theme-success-text)]" /> : <Icon icon="lucide:copy" />}
      </Button>
    </div>
  );
}

function ExampleStage({ example }: { example: StoryExample }) {
  const layout = cn(
    "min-w-0 items-center gap-3",
    example.full ? "grid grid-cols-1" : "flex flex-wrap",
  );
  const plain = example.background === "plain";
  return (
    <figure id={example.id} tabIndex={example.id ? -1 : undefined} className={cn("row-span-3 scroll-mt-[calc(var(--site-header-height)+4.5rem)] lg:scroll-mt-24 grid min-w-0 grid-rows-subgrid gap-y-2", example.full && "col-span-full")}>
      <figcaption className="type-control-label theme-text-secondary wrap-anywhere">{example.label}</figcaption>
      {example.background === "card" ? (
        <Surface variant="card" padding="sm" className={layout}>
          {example.render()}
        </Surface>
      ) : (
        <div className={cn(layout, !plain && "min-h-20 rounded-card bg-dose-surface-muted p-4")}>
          {example.render()}
        </div>
      )}
      {example.note ? (
        <p className="theme-text-muted max-w-[72ch] text-xs leading-relaxed wrap-anywhere">{example.note}</p>
      ) : null}
    </figure>
  );
}

function PropsTable({ props }: { props: PropDoc[] }) {
  return (
    <div className="overflow-x-auto rounded-control border border-[var(--theme-border-subtle)]">
      <table className="w-full border-collapse text-left text-xs">
        <thead>
          <tr className="text-[var(--theme-text-muted)]">
            <th className="px-3 py-2 font-medium">Prop</th>
            <th className="px-3 py-2 font-medium">Type</th>
            <th className="px-3 py-2 font-medium">Default</th>
            <th className="px-3 py-2 font-medium">Description</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-[var(--theme-border-subtle)]">
          {props.map((prop) => (
            <tr key={prop.name} className="align-top">
              <td className="px-3 py-2 font-mono text-[var(--theme-accent-strong)]">{prop.name}</td>
              <td className="px-3 py-2 font-mono text-[var(--theme-text-secondary)]">{prop.type}</td>
              <td className="px-3 py-2 font-mono text-[var(--theme-text-muted)]">{prop.default ?? "–"}</td>
              <td className="px-3 py-2 text-[var(--theme-text-secondary)]">{prop.description}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function GuidanceList({
  title,
  items,
  tone,
}: {
  title: string;
  items: string[];
  tone: "do" | "dont";
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <h4
        className="type-meta-label"
        style={{
          color: tone === "do" ? "var(--theme-success-text)" : "var(--theme-warning-text)",
        }}
      >
        {title}
      </h4>
      <ul className="flex flex-col gap-1 text-xs text-[var(--theme-text-secondary)]">
        {items.map((item) => (
          <li key={item} className="flex gap-2">
            <span aria-hidden className="text-[var(--theme-text-muted)]">
              {tone === "do" ? "+" : "–"}
            </span>
            <span>{item}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function StoryCard({
  story,
  activateExamples = false,
  term = "",
}: {
  story: StoryDef;
  activateExamples?: boolean;
  term?: string;
}) {
  const snippet = storyImport(story, term);
  const cardRef = useRef<HTMLDivElement>(null);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [examplesActive, setExamplesActive] = useState(activateExamples);

  useEffect(() => {
    if (activateExamples) {
      setExamplesActive(true);
      return;
    }
    const card = cardRef.current;
    if (!card || examplesActive) return;

    if (typeof IntersectionObserver === "undefined") {
      setExamplesActive(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setExamplesActive(true);
          observer.disconnect();
        }
      },
      { rootMargin: "600px 0px" },
    );
    observer.observe(card);
    return () => observer.disconnect();
  }, [activateExamples, examplesActive]);

  const hasDetails = story.props?.length || story.whenToUse?.length || story.whenNotToUse?.length || story.notes?.length;

  return (
    <div
      ref={cardRef}
      id={story.id}
      tabIndex={-1}
      className="@container flex min-w-0 scroll-mt-[calc(var(--site-header-height)+4.5rem)] lg:scroll-mt-24 flex-col gap-5 border-t border-[var(--theme-border-subtle)] pt-6"
    >
      <header className="flex min-w-0 flex-col gap-2">
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <h3 className="text-xl font-semibold tracking-tight wrap-anywhere">
            <KitLink className="theme-focus-ring rounded-control hover:text-dose-accent-strong" href={`#${story.id}`}>
              {story.name}
            </KitLink>
          </h3>
          {story.status ? (
            <span
              className="theme-text-muted text-xs font-medium"
              style={story.status === "stable" ? undefined : { color: STATUS_META[story.status].tone }}
            >
              {STATUS_META[story.status].label}
            </span>
          ) : null}
        </div>
        <p className="theme-text-secondary max-w-[76ch] text-sm leading-relaxed wrap-anywhere">{story.summary}</p>
        <CopyableCode key={snippet.code} {...snippet} />
      </header>

      {activateExamples || examplesActive ? (
        <div className="grid grid-cols-1 gap-x-6 gap-y-6 @min-[44rem]:grid-cols-2">
          {story.examples.map((example) => (
            <ExampleStage key={example.label} example={example} />
          ))}
        </div>
      ) : (
        <div aria-hidden="true" className="min-h-24 rounded-card bg-dose-surface-muted" />
      )}

      <div className="flex min-w-0 flex-col gap-2">
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
          {hasDetails ? (
            <button
              type="button"
              className="theme-focus-ring theme-text-secondary inline-flex min-h-8 items-center gap-2 rounded-control text-sm font-medium hover:text-dose-accent-strong [@media(pointer:coarse)]:min-h-11"
              aria-expanded={detailsOpen}
              aria-controls={`${story.id}-reference`}
              onClick={() => setDetailsOpen(!detailsOpen)}
            >
              {story.props?.length ? "Props and usage" : "Usage notes"}
              <ExpandIndicator isExpanded={detailsOpen} />
            </button>
          ) : null}
          <code className="theme-text-muted text-xs wrap-anywhere">{story.source}</code>
        </div>
        {hasDetails ? (
          <div id={`${story.id}-reference`} hidden={!detailsOpen}>
            <div className="flex flex-col gap-4 pt-2">
              {story.props?.length ? <PropsTable props={story.props} /> : null}
              {(story.whenToUse?.length || story.whenNotToUse?.length) ? (
                <div className="grid grid-cols-1 gap-5 @min-[36rem]:grid-cols-2">
                  {story.whenToUse?.length ? <GuidanceList title="Use it for" items={story.whenToUse} tone="do" /> : null}
                  {story.whenNotToUse?.length ? <GuidanceList title="Alternatives" items={story.whenNotToUse} tone="dont" /> : null}
                </div>
              ) : null}
              {story.notes?.length ? (
                <ul className="theme-text-muted flex max-w-[84ch] list-disc flex-col gap-2 pl-4 text-xs leading-relaxed wrap-anywhere">
                  {story.notes.map((note) => <li key={note}>{note}</li>)}
                </ul>
              ) : null}
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}
