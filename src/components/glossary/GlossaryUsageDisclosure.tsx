"use client";

import { useEffect, useId, useState } from "react";
import { ExpandButton, ExpandIndicator } from "@/components/common/ExpandButton";
import { Button } from "@/components/ui/button";
import { useT } from "@/i18n/client";
import { glossaryUsageKind, type GlossaryUsageResponse } from "@/lib/glossary/glossaryUsage";

const COMPACT_LINK_COUNT = 3;

// A reopened panel shows what it already loaded instead of fetching again.
const loadedUsage = new Map<string, GlossaryUsageResponse>();
const usageKey = (term: string, kind?: string | null) => `${kind ?? ""}\u0000${term}`;

/** Holds the fetch state. Mounts only while a reader has the usage open. */
function GlossaryUsagePanel({
  id,
  term,
  kind,
  initialData,
  active,
  hidden,
  className,
}: {
  id: string;
  term: string;
  kind?: string | null;
  initialData?: GlossaryUsageResponse | null;
  active: boolean;
  hidden?: boolean;
  className: string;
}) {
  const t = useT();
  const key = usageKey(term, kind);
  const [showAll, setShowAll] = useState(false);
  const [data, setDataState] = useState<GlossaryUsageResponse | null>(
    () => initialData ?? loadedUsage.get(key) ?? null,
  );
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);

  async function load(offset = 0) {
    if (loading) return;
    setLoading(true);
    setError(false);
    try {
      const usageKind = glossaryUsageKind(kind);
      const response = await fetch(`/api/glossary-usage?${new URLSearchParams({ term, offset: String(offset), ...(usageKind ? { kind: usageKind } : {}) })}`);
      if (!response.ok) throw new Error("Usage request failed");
      const next: GlossaryUsageResponse = await response.json();
      setDataState((current) => {
        const merged = offset && current
          ? { ...next, nodes: [...new Map([...current.nodes, ...next.nodes].map((node) => [node.id, node])).values()] }
          : next;
        loadedUsage.set(key, merged);
        return merged;
      });
    } catch {
      setError(true);
    } finally {
      setLoading(false);
    }
  }

  // Load on first open. A collapsed panel resets to the short list.
  useEffect(() => {
    if (!active) {
      setShowAll(false);
      return;
    }
    if (!data && !loading) void load();
    // Only the open state should start a request.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active]);

  const visibleNodes = data ? (showAll ? data.nodes : data.nodes.slice(0, COMPACT_LINK_COUNT)) : [];
  const hiddenCount = data ? data.nodes.length - COMPACT_LINK_COUNT : 0;

  return (
    <div id={id} hidden={hidden} aria-busy={loading} className={className}>
      {data ? (
        <>
          <p className="theme-text-muted" title={t(data.coverage)}>
            {data.totalSourceNodes} {t("matching source locations")} · {t("Partial coverage")}
          </p>
          {data.nodes.length ? (
            <ul id={`${id}-links`} className="space-y-1 break-words">
              {visibleNodes.map((node) => (
                <li key={node.id} className="leading-snug">
                  <a href={node.href} className="theme-accent-underline underline underline-offset-2 hover:theme-text-primary" lang="en">
                    {node.title}
                  </a>
                  <span className="theme-text-muted" lang="en"> · {node.context}</span>
                </li>
              ))}
            </ul>
          ) : <p>{t("No matching source locations in the covered sources.")}</p>}
          {hiddenCount > 0 ? (
            <ExpandButton
              variant="faint"
              isExpanded={showAll}
              ariaControls={`${id}-links`}
              ariaLabel={`${t("More source links")}: ${term}`}
              onToggle={() => setShowAll(!showAll)}
            >
              {showAll ? t("Show fewer links") : t("Show {{count}} more", { count: hiddenCount })}
            </ExpandButton>
          ) : null}
        </>
      ) : null}
      {loading ? <p role="status">{t("Loading usage sources...")}</p> : null}
      {error ? (
        <div role="alert" className="space-y-2">
          <p>{t("Usage sources could not be loaded.")}</p>
          <Button type="button" variant="outline" size="xs" onClick={() => void load(data?.nextOffset ?? 0)}>{t("Try again")}</Button>
        </div>
      ) : showAll && data?.nextOffset != null ? (
        <Button
          type="button"
          variant="outline"
          size="xs"
          className="h-auto min-h-7 max-w-full whitespace-normal"
          disabled={loading}
          onClick={() => void load(data.nextOffset!)}
        >
          {t("Show more source locations")}
          <ExpandIndicator isExpanded={false} />
        </Button>
      ) : null}
    </div>
  );
}

/**
 * A row-sized usage control for long lists. The list owns the open state, so
 * a closed row holds no state of its own and mounts no panel.
 */
export function GlossaryUsageToggle({
  term,
  kind,
  labelledBy,
  expanded,
  onToggle,
}: {
  term: string;
  kind?: string | null;
  labelledBy: string;
  expanded: boolean;
  onToggle: (term: string) => void;
}) {
  const t = useT();
  const id = `glossary-usage-${encodeURIComponent(term)}`;
  return (
    <>
      <button
        aria-expanded={expanded}
        aria-controls={expanded ? id : undefined}
        aria-labelledby={labelledBy}
        onClick={() => onToggle(term)}
      >
        {t("Where it is used")}
        <ExpandIndicator isExpanded={expanded} />
      </button>
      {expanded ? (
        <GlossaryUsagePanel
          id={id}
          term={term}
          kind={kind}
          active
          className="space-y-1.5 text-xs theme-text-secondary"
        />
      ) : null}
    </>
  );
}

export function GlossaryUsageDisclosure({
  term,
  kind,
  initialData = null,
}: {
  term: string;
  kind?: string | null;
  initialData?: GlossaryUsageResponse | null;
}) {
  const t = useT();
  const id = useId();
  const [expanded, setExpanded] = useState(false);

  return (
    <div className="mt-1 w-full text-xs theme-text-secondary">
      <ExpandButton
        variant="inline"
        className="-ml-1 text-current"
        isExpanded={expanded}
        ariaControls={id}
        ariaLabel={`${t("Where it is used")}: ${term}`}
        onToggle={() => setExpanded(!expanded)}
      >
        {t("Where it is used")}
      </ExpandButton>
      <GlossaryUsagePanel
        id={id}
        term={term}
        kind={kind}
        initialData={initialData}
        active={expanded}
        hidden={!expanded}
        className="mt-1 space-y-1.5"
      />
    </div>
  );
}
