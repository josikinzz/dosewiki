"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { DevToolSection } from "@/features/dev/pages/DevToolSection";
import { EditorNavTabs, LoadErrorState } from "@/features/dev/components";
import type { AppRole } from "@/lib/auth/roles";
import { RowSkeletons } from "../glossary/workbenchParts";
import { CreditSetting } from "./CreditSetting";
import { MySuggestions } from "./MySuggestions";
import { fetchMine, type MineResponse } from "./proofreadingModel";
import { SuggestionQueue } from "./SuggestionQueue";
import { SuggestPanel } from "./SuggestPanel";

type Section = "queue" | "suggest" | "mine" | "credit";

const LABEL: Record<Section, string> = { queue: "To review", suggest: "Suggest", mine: "My suggestions", credit: "Credit" };

export function ProofreadingTab({ viewerRole }: { viewerRole: AppRole | null }) {
  const [mine, setMine] = useState<MineResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [section, setSection] = useState<Section | null>(null);

  const latest = useRef(0);
  const load = useCallback(async () => {
    const request = ++latest.current;
    setError(null);
    try {
      const response = await fetchMine();
      if (request === latest.current) setMine(response);
    } catch (cause) {
      if (request === latest.current) setError(cause instanceof Error ? cause.message : "Unable to load proofreading.");
    }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const translating = useMemo(() => (mine ? mine.locales.filter((locale) => !mine.proofreads.includes(locale)) : []), [mine]);
  const sections = useMemo<Section[]>(() => {
    if (!mine) return [];
    return [
      ...(translating.length ? (["queue"] as const) : []),
      ...(mine.proofreads.length ? (["suggest"] as const) : []),
      ...(mine.proofreads.length || mine.suggestions.length ? (["mine"] as const) : []),
      "credit" as const,
    ];
  }, [mine, translating]);
  const active = section && sections.includes(section) ? section : sections[0] ?? null;
  const pending = mine?.suggestions.filter((suggestion) => suggestion.status === "pending").length ?? 0;

  return (
    <DevToolSection
      tool="proofreading"
      viewerRole={viewerRole}
      description={active === "suggest" ? "Choose a page and suggest a correction. A translator reviews it before readers see it." : undefined}
    >
      {error ? <LoadErrorState message={error} what="proofreading" onRetry={() => void load()} /> : null}
      {!mine && !error ? <RowSkeletons rows={3} label="proofreading" /> : null}
      {mine && active ? (
        <div className="space-y-5">
          <EditorNavTabs
            label="Proofreading view"
            value={active}
            onChange={(next) => setSection(next as Section)}
            options={sections.map((value) => ({
              value,
              label: value === "mine" && pending ? `${LABEL[value]} (${pending} waiting)` : LABEL[value],
            }))}
          />
          {!mine.proofreads.length && !translating.length ? (
            <p className="theme-text-muted max-w-[65ch] text-sm">You have no proofreading languages yet. An admin can add one from People, or send you a proofreading invite.</p>
          ) : null}
          {active === "queue" ? <SuggestionQueue key={translating.join(",")} locales={translating} /> : null}
          {mine.proofreads.length ? <SuggestPanel active={active === "suggest"} locales={mine.proofreads} onChanged={load} /> : null}
          {active === "mine" ? <MySuggestions suggestions={mine.suggestions} onChanged={() => void load()} /> : null}
          {active === "credit" ? <CreditSetting translating={translating.length > 0} proofreading={mine.proofreads.length > 0} /> : null}
        </div>
      ) : null}
    </DevToolSection>
  );
}
