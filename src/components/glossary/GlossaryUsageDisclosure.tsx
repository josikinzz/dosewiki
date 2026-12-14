"use client";

import { useId, useState } from "react";
import { ExpandButton, ExpandIndicator } from "@/components/common/ExpandButton";
import { Button } from "@/components/ui/button";
import { useT } from "@/i18n/client";
import { glossaryUsageKind, type GlossaryUsageResponse } from "@/lib/glossary/glossaryUsage";

const COMPACT_LINK_COUNT = 3;

export function GlossaryUsageDisclosure({
  term,
  kind,
  initialData = null,
  compactLabelledBy,
}: {
  term: string;
  kind?: string | null;
  initialData?: GlossaryUsageResponse | null;
  compactLabelledBy?: string;
}) {
  const t = useT();
  const id = useId();
  const [expanded, setExpanded] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const [data, setData] = useState<GlossaryUsageResponse | null>(initialData);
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
      setData((current) => offset && current
        ? { ...next, nodes: [...new Map([...current.nodes, ...next.nodes].map((node) => [node.id, node])).values()] }
        : next);
    } catch {
      setError(true);
    } finally {
      setLoading(false);
    }
  }
  const visibleNodes = data ? (showAll ? data.nodes : data.nodes.slice(0, COMPACT_LINK_COUNT)) : [];
  const hiddenCount = data ? data.nodes.length - COMPACT_LINK_COUNT : 0;

  const ariaLabel = `${t("Where it is used")}: ${term}`;
  const toggle = () => {
    setExpanded(!expanded);
    if (expanded) setShowAll(false);
    if (!expanded && !data && !loading) void load();
  };
  const panelContent = (
    <>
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
    </>
  );

  if (compactLabelledBy) {
    return (
      <>
        <button
          aria-expanded={expanded}
          aria-controls={expanded ? id : undefined}
          aria-labelledby={compactLabelledBy}
          onClick={toggle}
        >
          {t("Where it is used")}
          <ExpandIndicator isExpanded={expanded} />
        </button>
        {expanded ? (
          <div id={id} aria-busy={loading} className="space-y-1.5 text-xs theme-text-secondary">
            {panelContent}
          </div>
        ) : null}
      </>
    );
  }

  return (
    <div className="mt-1 w-full text-xs theme-text-secondary">
      <ExpandButton
        variant="inline"
        className="-ml-1 text-current"
        isExpanded={expanded}
        ariaControls={id}
        ariaLabel={ariaLabel}
        onToggle={toggle}
      >
        {t("Where it is used")}
      </ExpandButton>
      <div id={id} hidden={!expanded} aria-busy={loading} className="mt-1 space-y-1.5">
        {panelContent}
      </div>
    </div>
  );
}
