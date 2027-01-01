"use client";

import { useId, useState, type ReactNode } from "react";
import { ProseDisclosure } from "@/components/common/ExpandButton";
import {
  ArticleSection,
  ArticleSectionGroup,
} from "@/components/common/ArticleSection";
import {
  StatusBadge,
  type StatusBadgeTone,
} from "@/components/common/StatusBadge";
import type { CarcinogenicityLevel } from "@/schema";
import { iconSlug } from "@/utils/josieIcons";
import { slugify } from "@/utils/slug";
import { msg, useT, type Translate } from "@/i18n/client";
import {
  CarcinogenicityLevelBadge,
  EvidenceLevelIndicator,
} from "./HarmPotentialBadges";
import {
  CARCINOGENICITY_LEVEL_CONFIG,
  EVIDENCE_LEVEL_CONFIG,
} from "./harmPotentialLabels";
import { SafetyMasonry } from "./SafetyMasonry";

/** A dash for sighted readers, a word for screen readers. */
function MissingValue() {
  const t = useT();
  return (
    <>
      <span aria-hidden="true">–</span>
      <span className="sr-only">{t("Unknown")}</span>
    </>
  );
}

const DEFAULT_ORGAN_SYSTEM_ICON = "healthicons:body-outline";
const ORGAN_SYSTEM_LABELS = [
  msg("Urinary System"),
  msg("Urinary"),
  msg("Hepatic"),
  msg("Central Nervous System"),
  msg("Renal"),
  msg("Respiratory"),
  msg("Respiratory System"),
  msg("Pulmonary"),
  msg("Cardiovascular"),
  msg("Digestive"),
  msg("Gastrointestinal"),
  msg("Hematological"),
  msg("Dermatological"),
  msg("Skin (Levamisole-Related)"),
  msg("Endocrine"),
  msg("Endocrine System"),
  msg("Immunological"),
  msg("Immune System"),
  msg("Musculoskeletal"),
  msg("Skeletal"),
  msg("Auditory"),
  msg("Nasal"),
  msg("Nasal Cavity"),
  msg("Nasal/Upper Respiratory"),
  msg("Oral/Dental"),
  msg("Pulmonary/Vascular"),
  msg("Reproductive"),
  msg("Thermoregulation"),
  msg("Thermoregulatory"),
];

function getOrganSystemIcon(system: string | undefined, t: Translate) {
  if (!system) return DEFAULT_ORGAN_SYSTEM_ICON;
  const direct = `organ:${slugify(system)}`;
  if (iconSlug(direct)) return direct;
  const normalized = system.trim().toLowerCase();
  const label = ORGAN_SYSTEM_LABELS.find(
    (key) => t(key).trim().toLowerCase() === normalized,
  );
  return label ? `organ:${slugify(label)}` : DEFAULT_ORGAN_SYSTEM_ICON;
}

type Ld50Entry = {
  species?: string;
  route?: string;
  value?: number | null;
  unit?: string;
};
type Evidence = {
  human_epidemiological?: "none" | "negative" | "limited" | "positive";
  animal_models?: {
    species?: string[];
    level?: "none" | "negative" | "limited" | "positive";
  };
  in_vitro?: { type?: string; assay_type?: string };
  mechanistic?: {
    basis?: string;
    level?: "none" | "negative" | "limited" | "positive";
  };
};
export interface ToxicityViewModel {
  lethal: { ld50: Ld50Entry[]; hasNotes: boolean; hasLegacy: boolean };
  organs: Array<{
    system?: string;
    hasFindings: boolean;
    hasMechanism: boolean;
    hasNotes: boolean;
  }>;
  hasLegacyOrgan: boolean;
  carcinogenicity: {
    level: CarcinogenicityLevel | null;
    evidence: Evidence | null;
    hasDescription: boolean;
  };
  antibiotic: { level: CarcinogenicityLevel | null; hasDescription: boolean };
}
export interface ToxicityContentSlots {
  lethalNotes?: ReactNode;
  legacyLd50?: ReactNode;
  organs: Array<{
    findings?: ReactNode;
    mechanism?: ReactNode;
    notes?: ReactNode;
  }>;
  legacyOrgan?: ReactNode;
  carcinogenicity?: ReactNode;
  antibiotic?: ReactNode;
}

function LethalCard({
  model,
  slots,
}: {
  model: ToxicityViewModel["lethal"];
  slots: ToxicityContentSlots;
}) {
  const t = useT();
  return (
    <ArticleSection.InfoCard
      title={t("Lethal Dosage")}
      icon="tabler:grave"
      padding="sm"
      variant="nested"
      className="break-inside-avoid"
      contentClassName="space-y-3"
    >
      {model.hasNotes && <p className="theme-text-secondary">{slots.lethalNotes}</p>}
      {model.hasLegacy && <p className="theme-text-secondary">{slots.legacyLd50}</p>}
      {model.ld50.length > 0 && (
        <div className="flex flex-col gap-2">
          {model.hasNotes && (
            <h5 className="text-xs font-medium uppercase tracking-wider theme-text-muted">
              {t("LD50 Data")}
            </h5>
          )}
          {model.ld50.length === 1 && !model.ld50[0].species ? (
            <p>
              {model.ld50[0].unit ||
                `${model.ld50[0].value} ${model.ld50[0].unit}`}
            </p>
          ) : (
            <div className="theme-ld50-table-panel overflow-x-auto rounded-card">
              <table className="w-full text-sm">
                <caption className="sr-only">{t("LD50 Data")}</caption>
                <thead>
                  <tr className="theme-ld50-table-head text-xs uppercase tracking-wider theme-text-muted">
                    <th scope="col" className="px-2 py-2 sm:px-4 text-start font-medium">
                      {t("Species")}
                    </th>
                    <th scope="col" className="px-2 py-2 sm:px-4 text-start font-medium">
                      {t("Route")}
                    </th>
                    <th scope="col" className="px-2 py-2 sm:px-4 text-right font-medium">
                      {t("Value")}
                    </th>
                  </tr>
                </thead>
                <tbody className="theme-ld50-table-body">
                  {model.ld50.map((entry, index) => (
                    <tr key={index} className="theme-ld50-table-row transition">
                      <th scope="row" data-row-header="" className="px-2 py-2 sm:px-4 text-start font-medium theme-text-primary">
                        {entry.species || <MissingValue />}
                      </th>
                      <td className="px-2 py-2 sm:px-4 theme-text-muted">
                        {entry.route || <MissingValue />}
                      </td>
                      <td className="px-2 py-2 sm:px-4 text-right font-mono theme-text-primary">
                        {entry.value != null
                          ? `${entry.value} ${entry.unit}`
                          : entry.unit || <MissingValue />}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </ArticleSection.InfoCard>
  );
}
function OrganCard({
  model,
  slot,
}: {
  model: ToxicityViewModel["organs"][number];
  slot: ToxicityContentSlots["organs"][number];
}) {
  const t = useT();
  const [expanded, setExpanded] = useState(false);
  const panelId = useId();
  const title = model.system ? t(model.system) : t("Organ Toxicity");
  const hasDetails = model.hasMechanism || model.hasNotes;
  const label = model.hasMechanism
    ? model.hasNotes
      ? t("Mechanism and notes")
      : t("Mechanism")
    : t("Notes");
  return (
    <ArticleSection.InfoCard
      title={title}
      icon={getOrganSystemIcon(model.system, t)}
      padding="sm"
      variant="nested"
      contentClassName="flex flex-col gap-3"
    >
      {model.hasFindings && (
        <p>
          {slot.findings}
          {hasDetails && (
            <ProseDisclosure
              ariaLabel={
                expanded
                  ? t("Collapse {{base}}", { base: `${title} · ${label}` })
                  : t("Expand {{base}}", { base: `${title} · ${label}` })
              }
              ariaControls={panelId}
              isExpanded={expanded}
              onToggle={() => setExpanded((value) => !value)}
            />
          )}
        </p>
      )}
      {hasDetails && (
        <div id={panelId} hidden={model.hasFindings && !expanded}>
          <div className="theme-reveal-enter space-y-3">
            {model.hasMechanism && (
              <div className="text-sm">
                <span className="theme-text-secondary mb-1 block text-xs font-semibold">
                  {t("Mechanism")}
                </span>
                <p className="theme-text-secondary leading-relaxed">
                  {slot.mechanism}
                </p>
              </div>
            )}
            {model.hasNotes && (
              <div className="text-sm">
                <span className="theme-text-secondary mb-1 block text-xs font-semibold">
                  {t("Notes")}
                </span>
                <p className="theme-text-secondary leading-relaxed">
                  {slot.notes}
                </p>
              </div>
            )}
          </div>
        </div>
      )}
    </ArticleSection.InfoCard>
  );
}
function EvidencePanel({ evidence }: { evidence: Evidence }) {
  const t = useT();
  return (
    <div className="rounded-control bg-[color:color-mix(in_srgb,var(--theme-surface-strong)_42%,var(--theme-panel-base))] p-3 text-sm">
      <div className="mb-2 text-xs font-bold uppercase tracking-wider theme-text-muted">
        {t("Evidence Basis")}
      </div>
      <div className="grid gap-y-2">
        <EvidenceLevelIndicator
          level={evidence.human_epidemiological}
          label={t("Human Epidemiological")}
        />
        {evidence.animal_models && (
          <div className="flex flex-wrap items-center justify-between gap-x-3">
            <span className="theme-text-muted">{t("Animal Models")}</span>
            <div className="text-right">
              <span
                className={
                  EVIDENCE_LEVEL_CONFIG[evidence.animal_models.level || "none"]
                    ?.color || "theme-text-muted"
                }
              >
                {t(
                  EVIDENCE_LEVEL_CONFIG[evidence.animal_models.level || "none"]
                    ?.label || "None",
                )}
              </span>
              {evidence.animal_models.species?.length ? (
                <div className="text-xs theme-text-subtle">
                  ({evidence.animal_models.species.join(", ")})
                </div>
              ) : null}
            </div>
          </div>
        )}
        {evidence.in_vitro && (
          <div className="flex flex-wrap items-center justify-between gap-x-3">
            <span className="theme-text-muted">{t("In Vitro")}</span>
            <div className="text-right theme-text-primary">
              {evidence.in_vitro.type}
              {evidence.in_vitro.assay_type && (
                <div className="text-xs theme-text-subtle">
                  {evidence.in_vitro.assay_type}
                </div>
              )}
            </div>
          </div>
        )}
        {evidence.mechanistic && (
          <div className="flex flex-wrap items-center justify-between gap-x-3">
            <span className="theme-text-muted">{t("Mechanistic")}</span>
            <span
              className={
                EVIDENCE_LEVEL_CONFIG[evidence.mechanistic.level || "none"]
                  ?.color || "theme-text-muted"
              }
            >
              {t(
                EVIDENCE_LEVEL_CONFIG[evidence.mechanistic.level || "none"]
                  ?.label || "None",
              )}
            </span>
          </div>
        )}
      </div>
    </div>
  );
}

export function ToxicitySubsectionView({
  model,
  slots,
}: {
  model: ToxicityViewModel;
  slots: ToxicityContentSlots;
}) {
  const t = useT();
  const hasCarcinogenicity =
    model.carcinogenicity.level !== "unknown" &&
    model.carcinogenicity.level !== "no_evidence" &&
    (model.carcinogenicity.hasDescription ||
      model.carcinogenicity.level != null);
  const hasAntibiotic =
    model.antibiotic.level !== "unknown" &&
    model.antibiotic.level !== "no_evidence" &&
    (model.antibiotic.hasDescription || model.antibiotic.level != null);
  const hasLethal =
    model.lethal.hasNotes ||
    model.lethal.hasLegacy ||
    model.lethal.ld50.length > 0;
  const count =
    model.organs.length +
    (model.hasLegacyOrgan ? 1 : 0) +
    (hasCarcinogenicity ? 1 : 0) +
    (hasAntibiotic ? 1 : 0);
  if (!hasLethal && count === 0) return null;
  return (
    <ArticleSectionGroup
      heading={t("Toxicity")}
      icon="healthicons:poison-24px"
      spacing="compact"
      headingClassName="text-lg font-bold leading-7 tracking-tight sm:text-xl sm:leading-8"
      iconClassName="scale-110"
    >
      <div className="theme-safety-cards">
        {hasLethal && <LethalCard model={model.lethal} slots={slots} />}
        {count > 0 && (
          <SafetyMasonry count={count}>
            {model.organs.map((organ, index) => (
              <OrganCard key={index} model={organ} slot={slots.organs[index]} />
            ))}
            {model.hasLegacyOrgan && (
              <ArticleSection.InfoCard
                title={t("Organ Toxicity")}
                icon={DEFAULT_ORGAN_SYSTEM_ICON}
                padding="sm"
                variant="nested"
              >
                <p className="theme-text-secondary">{slots.legacyOrgan}</p>
              </ArticleSection.InfoCard>
            )}
            {hasCarcinogenicity && (
              <ArticleSection.InfoCard
                title={t("Carcinogenicity")}
                icon="risk:carcinogenicity"
                accessory={
                  <CarcinogenicityLevelBadge
                    level={model.carcinogenicity.level}
                  />
                }
                padding="sm"
                variant="nested"
                contentClassName="space-y-3"
              >
                {model.carcinogenicity.hasDescription && (
                  <p className="theme-text-secondary">{slots.carcinogenicity}</p>
                )}
                {model.carcinogenicity.evidence && (
                  <EvidencePanel evidence={model.carcinogenicity.evidence} />
                )}
              </ArticleSection.InfoCard>
            )}
            {hasAntibiotic && (
              <ArticleSection.InfoCard
                title={t("Antibiotic Function")}
                icon="streamline:bacteria-virus-cells-biology"
                accessory={
                  model.antibiotic.level ? (
                    <StatusBadge
                      tone={
                        (CARCINOGENICITY_LEVEL_CONFIG[model.antibiotic.level]
                          ?.tone as StatusBadgeTone) || "white"
                      }
                      className={
                        CARCINOGENICITY_LEVEL_CONFIG[model.antibiotic.level]
                          ?.badgeClass || "theme-badge-surface"
                      }
                    >
                      {t(
                        CARCINOGENICITY_LEVEL_CONFIG[model.antibiotic.level]
                          ?.label || model.antibiotic.level,
                      )}
                    </StatusBadge>
                  ) : null
                }
                padding="sm"
                variant="nested"
              >
                {model.antibiotic.hasDescription && <p className="theme-text-secondary">{slots.antibiotic}</p>}
              </ArticleSection.InfoCard>
            )}
          </SafetyMasonry>
        )}
      </div>
    </ArticleSectionGroup>
  );
}
