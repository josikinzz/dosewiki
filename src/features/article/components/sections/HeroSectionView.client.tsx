"use client";

import { SmartLink } from "@/components/common/SmartLink";
import { memo, useRef, useState, type ReactNode } from "react";
import { ExpandButton } from "@/components/common/ExpandButton";
import { Icon } from "@/components/common/Icon";
import { PublicNameChip } from "@/components/common/PublicTokens";
import {
  MOLECULE_ALT_FALLBACK_MESSAGE,
  MOLECULE_ALT_MESSAGE,
} from "@/data/builders/articleChemistryPresentation";
import { useT, useUiLocale } from "@/i18n/client";
import { localizedSubstanceName } from "@/i18n/substanceNames";
import { isRtlLocale } from "@/i18n/localeDirection";
import {
  getCategoryIcon,
  getChemicalClassIcon,
} from "@/data/config/categoryIcons";
import { ChemicalClassName } from "@/features/chemical-classes/components/ChemicalClassLabel";
import type { SubstanceArticle } from "@/schema";
import type { ArticleChemistryPresentation } from "@/data/builders/articleChemistryPresentation";
import type { MoleculeAsset } from "@/types/content";
import { iconSlug } from "@/utils/josieIcons";
import { isPlainLeftClick } from "@/utils/navigation";
import { publicHref } from "@/utils/publicHref";
import { EditableSlot, EditableValue, useArticleEdit } from "../../editing";
import { HeroMoleculeImage } from "./heroMoleculeImages.client";
import { useEditSlots } from "../../EditSlots";
import { ArticleOpening, useArticleInfobox } from "../ArticleReadingFlow.client";
import { useHeroTitleFit } from "./heroTitleFit.client";

const MAX_VISIBLE_NAMES = 5;

// Only subscript atom counts in plain molecular formulas. Leave charges,
// hydrates and preformatted identifiers exactly as the editor supplied them.
function renderFormula(value: string) {
  if (!/^(?:[A-Z][a-z]?\d*)+$/.test(value)) return value;
  return value.split(/(\d+)/).map((part, index) =>
    index % 2 ? <sub key={index}>{part}</sub> : part,
  );
}

function StructureCaption({
  identifiers,
  toggle,
  expanded,
  panelId,
}: {
  identifiers: ArticleChemistryPresentation["identifiers"];
  toggle: ReactNode;
  expanded: boolean;
  panelId: string;
}) {
  const t = useT();
  const field = useEditSlots()?.field;
  const formula = identifiers.find((item) => item.key === "molecular_formula");
  const weight = identifiers.find((item) => item.key === "molecular_weight");
  const details = identifiers.filter((item) => item !== formula && item !== weight);
  return (
    <div className="theme-structure-caption">
      <div className="theme-structure-summary">
        <div className="flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-1 empty:hidden">
          {formula && (
            <span className="theme-text-primary text-sm font-medium">
              <span className="sr-only">{t(formula.label)} </span>
              <span lang="en" dir="ltr">
                {field?.("identification.molecular_formula", renderFormula(formula.value)) ?? renderFormula(formula.value)}
              </span>
            </span>
          )}
          {weight && (
            <span className="theme-text-muted text-xs tabular-nums">
              <span className="sr-only">{t(weight.label)} </span>
              <span lang="en" dir="ltr">{field?.("identification.molecular_weight", weight.value) ?? weight.value}</span>
            </span>
          )}
        </div>
        {details.length > 0 && toggle}
      </div>
      {details.length > 0 && (
        <dl id={panelId} hidden={!expanded} className="theme-structure-details">
          {details.map((item) => (
            <div key={item.key}>
              <dt className="theme-fact-label">{t(item.label)}</dt>
              <dd lang="en" dir="ltr" className="theme-text-secondary">
                {field?.("identification." + item.key, item.value) ?? (item.format === "code" ? <code>{item.value}</code> : item.value)}
              </dd>
            </div>
          ))}
        </dl>
      )}
    </div>
  );
}

// "2-" alone on a line reads as a fragment, so it wraps with its word.
function keepLocant(name: string) {
  const match = /^[\d,]+-\p{L}/u.exec(name);
  if (!match) return name;
  return (
    <>
      <span data-title-locant="">{match[0]}</span>
      {name.slice(match[0].length)}
    </>
  );
}

// Keep the full translated term for assistive technology. Only the
// shared English suffix can be safely abbreviated on small screens.
function ClassLabel({ label }: { label: string }) {
  const [name, suffix] = label.split(/( Class)$/);
  return (
    <dt className="theme-fact-label">
      {name}
      {suffix && <span className="sr-only md:not-sr-only">{suffix}</span>}
    </dt>
  );
}

function getChemicalClassChips(labels: readonly string[]) {
  const seen = new Set<string>();
  return labels.map((label) => {
    const icon = getChemicalClassIcon(label);
    const slug = icon && iconSlug(icon);
    if (!slug || seen.has(slug)) return { label, icon: undefined };
    seen.add(slug);
    return { label, icon };
  });
}

export interface HeroSectionViewProps {
  slug?: string;
  title: SubstanceArticle["title"];
  identification: SubstanceArticle["identification"];
  classification: SubstanceArticle["classification"];
  priority: SubstanceArticle["priority"];
  indexCategories: SubstanceArticle["index_categories"];
  chemistryPresentation: ArticleChemistryPresentation;
  moleculeAsset?: MoleculeAsset;
  moleculeAssets?: MoleculeAsset[];
  summaryContent: ReactNode;
  dosageSection?: ReactNode;
  hasSummary: boolean;
  stubBanner: ReactNode;
  onSelectCategory?: (categoryKey: string) => void;
  onSelectClassification?: (
    type: "psychoactive" | "chemical",
    label: string,
  ) => void;
  linkableCategoryKeys?: readonly string[];
  showPreviewBadge?: boolean;
}
export const HeroSectionView = memo(function HeroSectionView({
  slug,
  title,
  identification,
  classification,
  priority,
  indexCategories,
  chemistryPresentation,
  moleculeAsset,
  moleculeAssets,
  summaryContent,
  dosageSection,
  stubBanner,
  hasSummary,
  onSelectCategory,
  onSelectClassification,
  linkableCategoryKeys,
  showPreviewBadge = true,
}: HeroSectionViewProps) {
  const t = useT();
  const locale = useUiLocale();
  const infobox = useArticleInfobox();
  const editing = useArticleEdit();
  const field = useEditSlots()?.field;
  const displayTitle = editing || field ? title : localizedSubstanceName(locale, slug, title);
  const showEnglishSubtitle = Boolean(title.trim()) && displayTitle !== title;
  const moleculeAlt = chemistryPresentation.molecule.hasLookupTitle
    ? t(MOLECULE_ALT_MESSAGE, {
        title: chemistryPresentation.molecule.lookupTitle,
      })
    : t(MOLECULE_ALT_FALLBACK_MESSAGE);

  const [isExpanded, setIsExpanded] = useState(false);
  const [namesExpanded, setNamesExpanded] = useState(false);
  const [moleculeEnlarged, setMoleculeEnlarged] = useState(false);
  const alternativeNamesPanelId = "hero-extra-names";
  const chemistryDetailsPanelId = "hero-chemistry-details";
  const resolvedMoleculeAsset = moleculeAsset ?? moleculeAssets?.[0];
  const titleRef = useRef<HTMLHeadingElement>(null);
  const moleculeUrl = resolvedMoleculeAsset?.url ?? null;
  const { titleFitPx, titleOwnRow } = useHeroTitleFit({ titleRef, title: displayTitle, infobox });

  const hasTitle = title.trim().length > 0;
  const hasIdentification =
    identification.alternative_names?.length ||
    identification.botanical_name ||
    identification.common_name ||
    identification.substitutive_name ||
    identification.iupac_name ||
    identification.smiles;
  const hasClassification =
    classification.psychoactive_class.length > 0 ||
    classification.chemical_class.length > 0;
  const hasCategories = indexCategories.length > 0;
  const visibility = { indexCategories, priority };
  const hasExpandableDetails = chemistryPresentation.hasIdentifiers;

  if (
    !hasTitle &&
    !hasIdentification &&
    !hasClassification &&
    !hasSummary &&
    !moleculeUrl &&
    !hasCategories &&
    !hasExpandableDetails
  ) {
    return <ArticleOpening dosageSection={dosageSection} />;
  }

  const chemistryToggle = hasExpandableDetails ? (
    <ExpandButton
      isExpanded={isExpanded}
      onToggle={() => setIsExpanded(!isExpanded)}
      label={t("Chemistry")}
      variant="inline"
      className="theme-accent-emphasis"
      ariaLabel={
        isExpanded
          ? t("Collapse chemistry details")
          : t("Expand chemistry details")
      }
      ariaControls={chemistryDetailsPanelId}
    />
  ) : null;
  const heading = (
    <>
      {showPreviewBadge && (
        <div className="type-chip-label theme-badge-surface absolute right-4 top-4 flex items-center gap-1.5 rounded-full px-2.5 py-1">
          <Icon icon="lucide:eye" size={14} />
          {t("Preview")}
        </div>
      )}
      {hasTitle ? (
        <>
          <h1
            ref={titleRef}
            data-hero-title
            aria-label={field ? title : undefined}
            data-hero-title-row={titleOwnRow || undefined}
            data-unbroken-title={/^\p{L}+$/u.test(displayTitle) || undefined}
            data-hero-title-scale={titleFitPx === null ? "normal" : "fitted"}
            className="type-page-title theme-accent-heading"
            style={
              titleFitPx === null ? undefined : { fontSize: `${titleFitPx}px` }
            }
          >
            <EditableValue label="Title" path="title" value={title}>
              {isRtlLocale(locale) && !showEnglishSubtitle ? (
                <span lang="en" dir="ltr">{displayTitle}</span>
              ) : (
                keepLocant(displayTitle)
              )}
            </EditableValue>
          </h1>
          {showEnglishSubtitle && (
            <p
              lang="en"
              dir="ltr"
              className="theme-text-muted mt-1 w-fit text-base font-medium tracking-normal sm:text-lg"
            >
              {title}
            </p>
          )}
        </>
      ) : (
        <EditableSlot
          emptyLabel="Add a title"
          label="Title"
          path="title"
          value={title ?? ""}
        />
      )}
    </>
  );
  const names = identification.alternative_names ?? [];
  const visibleNames = names.slice(0, MAX_VISIBLE_NAMES).join(", ");
  const showSubstitutiveName = editing || field || identification.substitutive_name !== title;
  const facts = (
    <div className="theme-article-facts">
      {identification.substitutive_name && showSubstitutiveName && (
        <div className="type-supporting-copy theme-text-secondary mt-3 flex items-start gap-3 type-reading-measure">
          <Icon
            icon="lucide:book-open-text"
            size={20}
            className="theme-icon-accent mt-0.5 flex-shrink-0"
          />
          <span className="theme-fact-label">{t("Substitutive name")}</span>
          <span>
            <EditableValue
              label="Substitutive name"
              path="identification.substitutive_name"
              value={identification.substitutive_name}
            >
              {identification.substitutive_name}
            </EditableValue>
          </span>
        </div>
      )}
      {!identification.substitutive_name && (
        <EditableSlot
          className="mt-3"
          emptyLabel="Add a substitutive name"
          label="Substitutive name"
          path="identification.substitutive_name"
          value={identification.substitutive_name ?? ""}
        />
      )}

      {names.length > 0 && (
        <div className="type-supporting-copy theme-text-secondary mt-3 flex items-start gap-3 type-reading-measure">
          <Icon
            icon="lucide:message-square-quote"
            size={20}
            className="theme-icon-accent mt-0.5 flex-shrink-0"
          />
          <span className="theme-fact-label">{t("Alternative names")}</span>
          <span id="hero-alternative-names">
            {field?.("identification.alternative_names", names.join(", ")) ?? visibleNames}
            {!field && names.length > MAX_VISIBLE_NAMES && (
              <>
                <ExpandButton
                  isExpanded={namesExpanded}
                  onToggle={() => setNamesExpanded(!namesExpanded)}
                  variant="count"
                  count={names.length - MAX_VISIBLE_NAMES}
                  className="type-chip-label"
                  ariaLabel={
                    namesExpanded
                      ? t("Collapse alternative names")
                      : t("Expand alternative names")
                  }
                  ariaControls={alternativeNamesPanelId}
                />
                <span id={alternativeNamesPanelId} hidden={!namesExpanded}>
                  {names.slice(MAX_VISIBLE_NAMES).join(", ")}
                </span>
              </>
            )}
          </span>
        </div>
      )}

      {identification.botanical_name && (
        <div className="type-supporting-copy theme-text-secondary mt-3 flex items-start gap-3 type-reading-measure">
          <Icon
            icon="lucide:leaf"
            size={20}
            className="theme-icon-accent mt-0.5 flex-shrink-0"
          />
          <span className="theme-fact-label">{t("Botanical name")}</span>
          <span className="italic">
            <EditableValue
              label="Botanical name"
              path="identification.botanical_name"
              value={identification.botanical_name}
            >
              {identification.botanical_name}
            </EditableValue>
          </span>
        </div>
      )}
      {!identification.botanical_name && (
        <EditableSlot
          className="mt-3"
          emptyLabel="Add a botanical name"
          label="Botanical name"
          path="identification.botanical_name"
          value={identification.botanical_name ?? ""}
        />
      )}

      {hasClassification && (
        <dl className="theme-article-classes">
          {classification.psychoactive_class.length > 0 && (
            <div>
              <ClassLabel label={t("Psychoactive Class")} />
              <dd className="flex flex-wrap items-center gap-x-1.5 gap-y-2">
                {classification.psychoactive_class.map((cls, index) => {
                  if (field) return <span key={cls}>{field(`classification.psychoactive_class[${index}]`, t(cls))}</span>;
                  const iconName = getCategoryIcon(cls);
                  return (
                    <PublicNameChip
                      as={SmartLink}
                      key={cls}
                      href={publicHref.classification(
                        "psychoactive",
                        cls,
                        visibility,
                      )}
                      onClick={
                        onSelectClassification
                          ? (event) => {
                              if (!isPlainLeftClick(event)) {
                                return;
                              }

                              event.preventDefault();
                              onSelectClassification("psychoactive", cls);
                            }
                          : undefined
                      }
                      icon={iconName}
                      className="max-w-full wrap-anywhere"
                      interactive
                    >
                      {t(cls)}
                    </PublicNameChip>
                  );
                })}
              </dd>
            </div>
          )}
          {classification.chemical_class.length > 0 && (
            <div>
              <ClassLabel label={t("Chemical Class")} />
              <dd className="flex flex-wrap items-center gap-x-1.5 gap-y-2">
                {getChemicalClassChips(classification.chemical_class).map(
                  ({ label, icon }, index) => field ? (
                    <span key={label}>{field(`classification.chemical_class[${index}]`, t(label))}</span>
                  ) : (
                    <PublicNameChip
                      as={SmartLink}
                      key={label}
                      href={publicHref.classification(
                        "chemical",
                        label,
                        visibility,
                      )}
                      icon={icon}
                      className="max-w-full"
                      onClick={
                        onSelectClassification
                          ? (event) => {
                              if (!isPlainLeftClick(event)) {
                                return;
                              }

                              event.preventDefault();
                              onSelectClassification("chemical", label);
                            }
                          : undefined
                      }
                      interactive
                    >
                      <span className="min-w-0 text-balance wrap-anywhere">
                        <ChemicalClassName label={t(label)} />
                      </span>
                    </PublicNameChip>
                  ),
                )}
              </dd>
            </div>
          )}
        </dl>
      )}

      {identification.common_name && identification.common_name !== title && (
        <div className="mt-6 space-y-1">
          <p className="type-detail-copy theme-text-secondary">
            <span className="theme-text-primary font-semibold">
              {t("Common name:")}
            </span>{" "}
            <EditableValue
              label="Common name"
              path="identification.common_name"
              value={identification.common_name}
            >
              {identification.common_name}
            </EditableValue>
          </p>
        </div>
      )}
      {!identification.common_name && (
        <EditableSlot
          className="mt-6"
          emptyLabel="Add a common name"
          label="Common name"
          path="identification.common_name"
          value={identification.common_name ?? ""}
        />
      )}

      {hasCategories && (
        <div className="mt-5 flex flex-wrap gap-2">
          {indexCategories.map((cat) => {
            const isLinkable =
              !linkableCategoryKeys ||
              linkableCategoryKeys.includes(cat.trim().toLowerCase());

            if (!isLinkable) {
              return (
                <PublicNameChip key={cat} icon="lucide:tag">
                  {t(cat)}
                </PublicNameChip>
              );
            }

            return (
              <PublicNameChip
                as={SmartLink}
                key={cat}
                href={publicHref.category(cat)}
                onClick={
                  onSelectCategory
                    ? (event) => {
                        if (!isPlainLeftClick(event)) {
                          return;
                        }

                        event.preventDefault();
                        onSelectCategory(cat);
                      }
                    : undefined
                }
                icon="lucide:tag"
                interactive
              >
                {t(cat)}
              </PublicNameChip>
            );
          })}
        </div>
      )}
    </div>
  );

  return (
    <ArticleOpening
      title={title || t("Identification")}
      heading={heading}
      facts={
        <>
          {(moleculeUrl || hasExpandableDetails) && (
            <div className="theme-article-structure">
              {moleculeUrl && (
                <HeroMoleculeImage
                  src={moleculeUrl}
                  alt={moleculeAlt}
                  enlarged={moleculeEnlarged}
                  onEnlargedChange={setMoleculeEnlarged}
                />
              )}
              {hasExpandableDetails && (
                <StructureCaption
                  identifiers={chemistryPresentation.identifiers}
                  toggle={chemistryToggle}
                  expanded={isExpanded}
                  panelId={chemistryDetailsPanelId}
                />
              )}
            </div>
          )}
          {facts}
        </>
      }
      summary={
        <>
          {stubBanner}
          {summaryContent}
        </>
      }
      dosageSection={dosageSection}
    />
  );
});
