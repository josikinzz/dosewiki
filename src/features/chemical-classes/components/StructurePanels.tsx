"use client";

import { useId, useMemo, useState } from "react";
import { IndexCard, IndexCardList, IndexCardListItem } from "@/components/common/IndexCard";
import { INDEX_PANEL_STACK_CLASS_NAME, IndexPanelGrid } from "@/components/common/IndexPanelLayout";
import { publicHref } from "@/utils/publicHref";
import { useT, useUiLocale } from "@/i18n/client";
import { sortSubstances, substanceGroupName } from "@/data/config/substanceGroups";

import { MoleculeImage } from "@/components/pages/MoleculeImage";
import { ExpandIndicator } from "@/components/common/ExpandButton";
import type { ChemicalClassMolecule, ChemicalClassPanel } from "../types";

const ROW_CAP = 8;
const CAP_SLACK = 2;

interface StructurePanelsProps {
  panels: ChemicalClassPanel[];
  molecules: ChemicalClassMolecule[];
}

function StructurePanel({
  panel,
  structureBySlug,
}: {
  panel: ChemicalClassPanel;
  structureBySlug: Map<string, string>;
}) {
  const t = useT();
  const locale = useUiLocale();
  const panelName = t(substanceGroupName(panel.name));
  const drugs = useMemo(() => sortSubstances(panel.drugs, locale), [panel.drugs, locale]);

  const listId = useId();
  const [expanded, setExpanded] = useState(false);
  const collapsible = panel.drugs.length > ROW_CAP + CAP_SLACK;
  const visibleDrugs = collapsible && !expanded ? drugs.slice(0, ROW_CAP) : drugs;

  return (
    <IndexCard
      icon={panel.icon}
      title={panelName}
      titleHref={panel.titleHref}
      visibleRowCount={visibleDrugs.length}
      count={panel.total}
      countLabel={panel.total === 1 ? t("1 substance") : t("{{count}} substances", { count: panel.total })}
      copySections={[{ items: drugs.map((drug) => drug.name) }]}
    >
      <div id={listId}>
        <IndexCardList>
          {visibleDrugs.map(({ name, slug }) => {
            const url = structureBySlug.get(slug);
            return (
              <IndexCardListItem
                key={slug}
                label={name}
                href={publicHref.substance(slug)}
                meta={url && (
                  <MoleculeImage
                    src={url}
                    alt={t("{{substance}} molecule structure", { substance: name })}
                    width={220}
                    height={100}
                    className="theme-molecule-image max-h-[4.5rem] w-auto max-w-full object-contain"
                  />
                )}
              />
            );
          })}
        </IndexCardList>
      </div>
      {collapsible ? (
        <button
          type="button"
          aria-expanded={expanded}
          aria-controls={listId}
          onClick={() => setExpanded((value) => !value)}
          className="theme-focus-ring theme-text-muted mt-2 inline-flex min-h-11 items-center gap-1.5 rounded-control px-2 text-sm underline-offset-4 hover:underline"
        >
          {expanded ? t("Show fewer") : t("Show all {{count}}", { count: panel.total })}
          <ExpandIndicator isExpanded={expanded} />
        </button>
      ) : null}
    </IndexCard>
  );
}

function panelWeight(panel: ChemicalClassPanel) {
  return Math.min(panel.drugs.length, ROW_CAP) + 2;
}

function splitPanels(panels: ChemicalClassPanel[]): [ChemicalClassPanel[], ChemicalClassPanel[]] {
  const total = panels.reduce((sum, panel) => sum + panelWeight(panel), 0);
  let best = panels.length;
  let bestImbalance = Number.POSITIVE_INFINITY;
  let left = 0;
  for (let index = 1; index <= panels.length; index += 1) {
    left += panelWeight(panels[index - 1]!);
    const imbalance = Math.abs(left - (total - left));
    if (imbalance < bestImbalance) {
      bestImbalance = imbalance;
      best = index;
    }
  }
  return [panels.slice(0, best), panels.slice(best)];
}

export function StructurePanels({ panels, molecules }: StructurePanelsProps) {
  const structureBySlug = useMemo(
    () => new Map(molecules.map((molecule) => [molecule.slug, molecule.url])),
    [molecules],
  );
  const [leftPanels, rightPanels] = useMemo(() => splitPanels(panels), [panels]);

  const columns = [leftPanels, rightPanels].filter((column) => column.length);
  return (
    <IndexPanelGrid columns={columns.length} widenSingle padded={false}>
      {columns.map((columnPanels, column) => (
        <div key={column} className={INDEX_PANEL_STACK_CLASS_NAME}>
          {columnPanels.map((panel) => (
            <StructurePanel key={panel.key} panel={panel} structureBySlug={structureBySlug} />
          ))}
        </div>
      ))}
    </IndexPanelGrid>
  );
}
