"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { ExpandButton } from "@/components/common/ExpandButton";
import { FormProvider, useWatch, type FieldPath } from "react-hook-form";
import type { UseArticleFormReturn } from "@/hooks/useArticleForm";
import { buildDevTagOptions } from "@/hooks/useDevTagOptions";
import type { SubstanceArticle } from "@/schema";
import { articleChangeIssues, articleIssueFieldPath, articleIssuesBlocking, describeArticleIssue, referenceIndexForPath } from "./articleIssues";
import { CITE_TOKEN_PATTERN } from "@/lib/citations/citationTokens";
import { sameArticleValue } from "../../../../server/lib/articleLifecycleValidation";
import { ArticleFormProvider } from "@/features/dev/forms/ArticleFormContext";
import { PublishedArticleProvider } from "@/features/dev/forms/PublishedArticleContext";
import { OverviewFieldsRHF } from "@/features/dev/forms/OverviewFieldsRHF";
import { ClassificationFieldsRHF } from "@/features/dev/forms/ClassificationFieldsRHF";
import { DosageDurationFieldsRHF } from "@/features/dev/forms/DosageDurationFieldsRHF";
import { SubjectiveEffectsFieldsRHF } from "@/features/dev/forms/subjective-effects";
import { ChemistryFieldsRHF } from "@/features/dev/forms/ChemistryFieldsRHF";
import { AddictionFieldsRHF, InteractionsFieldsRHF, ToleranceFieldsRHF, NotesFieldsRHF } from "@/features/dev/forms/ContentFieldsRHF";
import { HistoryCultureFieldsRHF } from "@/features/dev/forms/HistoryCultureFieldsRHF";
import { LegalityFieldsRHF } from "@/features/dev/forms/LegalityFieldsRHF";
import { ReferencesFieldsRHF } from "@/features/dev/forms/ReferencesFieldsRHF";
import { ReagentPreviewFieldsRHF } from "@/features/dev/forms/ReagentPreviewFieldsRHF";
import { ComparisonsFieldsRHF } from "@/features/dev/forms/ComparisonsFieldsRHF";
import { dosageDurationRouteKey } from "@/schema/substance/dosageDurationProjection";
import { DOSE_TIERS } from "@/features/dev/forms/doseRouteChecks";
import type { AdvisoryTarget } from "./articleAdvisories";
import type { ArticleEditorSection } from "../articleSections";

export { ARTICLE_SECTION_LABELS, type ArticleEditorSection } from "../articleSections";
export type SectionFormHandle = { collect: () => Promise<SubstanceArticle> };

type ReferenceFocus = { index: number; request: number };

export function ArticleSectionForm({ section, article, slug, form, handleRef, advisory, published = null, focusReference = null }: {
  section: ArticleEditorSection; article: SubstanceArticle; slug: string;
  published?: SubstanceArticle | null;
  advisory?: AdvisoryTarget | null;
  focusReference?: number | null;
  form: UseArticleFormReturn;
  handleRef: React.RefObject<SectionFormHandle | null>;
}) {
  const { methods } = form;
  const [referencesExpanded, setReferencesExpanded] = useState(focusReference !== null);
  const [referenceFocus, setReferenceFocus] = useState<ReferenceFocus | null>(focusReference === null ? null : { index: focusReference, request: 0 });
  const references = useWatch({ control: methods.control, name: "references" });
  const options = useMemo(() => buildDevTagOptions([article]), [article]);
  const initial = useRef(article);
  const formElement = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (!advisory) return;
    const frame = requestAnimationFrame(() => {
      const element = formElement.current;
      if (!element) return;
      let target: Element | RadioNodeList | null;
      if (advisory.section === "dosage") {
        const route = dosageDurationRouteKey(advisory.route);
        const index = methods.getValues("dosage.routes").findIndex((item) => dosageDurationRouteKey(item.route) === route);
        const path = DOSE_TIERS.some(([tier]) => tier === advisory.field)
          ? `dosage.routes.${index}.dose_ranges.${advisory.field}`
          : `duration.routes.${index}.stages.${advisory.field}`;
        target = element.elements.namedItem(path);
      } else {
        target = element.querySelector(`button[aria-label="Edit ${advisory.tier} entry ${advisory.index + 1}"]`);
      }
      if (target instanceof HTMLElement) {
        target.focus({ preventScroll: true });
        target.scrollIntoView({ block: "center" });
      }
    });
    return () => cancelAnimationFrame(frame);
  }, [advisory, methods]);
  useEffect(() => {
    if (focusReference !== null) setReferenceFocus((current) => ({ index: focusReference, request: (current?.request ?? 0) + 1 }));
  }, [focusReference]);
  useEffect(() => {
    if (!referenceFocus) return;
    if (section !== "references" && !referencesExpanded) { setReferencesExpanded(true); return; }
    const frame = requestAnimationFrame(() => {
      const card = formElement.current?.querySelector<HTMLElement>(`[data-reference-index="${referenceFocus.index}"]`);
      if (!card) return;
      card.scrollIntoView({ block: "center" });
      const field = card.querySelector<HTMLElement>("input:not([readonly]):not([disabled]), textarea:not([readonly]):not([disabled]), select:not([disabled])");
      field?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(frame);
  }, [referenceFocus, referencesExpanded, section]);
  useEffect(() => {
    handleRef.current = { collect: async () => {
      const activeField = document.activeElement;
      if (activeField instanceof HTMLElement && formElement.current?.contains(activeField)) activeField.blur();
      const invalidField = formElement.current?.querySelector<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>("input:invalid, textarea:invalid, select:invalid");
      if (invalidField) {
        setReferencesExpanded(true);
        requestAnimationFrame(() => invalidField.focus());
        throw new Error(invalidField.validationMessage);
      }
      const values = methods.getValues();
      const next = { ...article };
      const referencesChanged = !sameArticleValue(values.references, initial.current.references);
      for (const key of Object.keys(values) as (keyof SubstanceArticle)[]) {
        if (key.startsWith("_") || key === "editorial_review") continue;
        if (sameArticleValue(values[key], initial.current[key])) continue;
        const allowed = key === section || key === "references" || (section === "dosage" && key === "duration") || (section === "identification" && key === "title");
        const citationCleanup = referencesChanged && JSON.stringify(values[key])?.replace(CITE_TOKEN_PATTERN, "") === JSON.stringify(initial.current[key])?.replace(CITE_TOKEN_PATTERN, "");
        if (allowed || section === "references" || citationCleanup) {
          Object.assign(next, { [key]: values[key] });
        }
      }
      methods.clearErrors();
      const issues = articleIssuesBlocking(articleChangeIssues(next, article, { publication: false }), false);
      for (const issue of issues) methods.setError(articleIssueFieldPath(issue.path) as FieldPath<SubstanceArticle>, { type: "validate", message: issue.message });
      if (issues.some(issue => issue.path === "references" || issue.path.startsWith("references.") || issue.path.startsWith("references["))) setReferencesExpanded(true);
      const firstReference = issues.map((issue) => referenceIndexForPath(issue.path)).find((index) => index !== null);
      if (firstReference !== undefined && firstReference !== null) setReferenceFocus((current) => ({ index: firstReference, request: (current?.request ?? 0) + 1 }));
      if (issues.length) throw new Error(issues.map(describeArticleIssue).join("\n"));
      return next;
    } };
  }, [article, section, methods, handleRef]);
  const prefix = `context-${section}`;
  const citationGuidanceId = `${prefix}-citation-guidance`;
  const referencesId = `${prefix}-references`;
  let fields;
  switch (section) {
    case "summary": fields = <NotesFieldsRHF idPrefix={prefix} describedBy={citationGuidanceId} />; break;
    case "identification": fields = <><OverviewFieldsRHF idPrefix={prefix} categoryOptions={options.categories} indexCategoryOptions={options.indexCategories} identificationOnly /><p className="theme-text-muted text-sm">The structure drawing is edited in Molecules.</p><Button asChild variant="outline"><Link href={`/dev/molecule-editor/substances/${encodeURIComponent(slug)}`}>Open molecule editor</Link></Button></>; break;
    case "classification": fields = <><p className="theme-text-muted max-w-prose text-sm">This changes this substance's classification and derived index membership. Shared taxonomy names and other substances are unchanged. Suggestions come from this article only.</p><ClassificationFieldsRHF chemicalClassOptions={options.chemicalClasses} psychoactiveClassOptions={options.psychoactiveClasses} /></>; break;
    case "dosage": fields = <DosageDurationFieldsRHF idPrefix={prefix} />; break;
    case "subjective_effects": fields = <SubjectiveEffectsFieldsRHF idPrefix={prefix} pairedIndicator />; break;
    case "comparisons": fields = <ComparisonsFieldsRHF />; break;
    case "reagent_testing": fields = <ReagentPreviewFieldsRHF idPrefix={prefix} />; break;
    case "pharmacology": fields = <ChemistryFieldsRHF idPrefix={prefix} mechanismOptions={options.mechanismOfAction} />; break;
    case "interactions": fields = <><p className="theme-text-muted max-w-prose text-sm">These lists belong to this article only. The other substance's article and the shared interaction chart do not change with them.</p><InteractionsFieldsRHF embedded /></>; break;
    case "tolerance": fields = <ToleranceFieldsRHF idPrefix={prefix} embedded />; break;
    case "harm_potential": fields = <AddictionFieldsRHF idPrefix={prefix} pairedIndicator />; break;
    case "history_culture": fields = <HistoryCultureFieldsRHF idPrefix={prefix} embedded />; break;
    case "legality": fields = <LegalityFieldsRHF idPrefix={prefix} embedded />; break;
    case "references": fields = null; break;
  }
  return <PublishedArticleProvider value={published}><FormProvider {...methods}><ArticleFormProvider value={form}>
    <form ref={formElement} className="space-y-6" onSubmit={(event) => event.preventDefault()}>
      {fields}
      {section !== "references" && <p id={citationGuidanceId} className="theme-text-muted text-sm">Preserve stable [cite:reference-id] markers. Changed claims require a support recheck; an existing marker does not certify new wording.</p>}
      {section !== "references" ? (
        <section className="space-y-4">
          <ExpandButton
            variant="inline"
            className="min-h-11 w-full justify-between gap-3 text-sm font-semibold before:inset-0"
            isExpanded={referencesExpanded}
            onToggle={() => setReferencesExpanded((value) => !value)}
            label={`References and citation checks (${references?.length ?? 0})`}
            ariaLabel="References and citation checks"
            ariaControls={referencesId}
          />
          <div id={referencesId} hidden={!referencesExpanded}>
            {referencesExpanded ? <ReferencesFieldsRHF embedded highlightIndex={referenceFocus?.index ?? null} /> : null}
          </div>
        </section>
      ) : <ReferencesFieldsRHF embedded highlightIndex={referenceFocus?.index ?? null} />}
    </form>
  </ArticleFormProvider></FormProvider></PublishedArticleProvider>;
}
