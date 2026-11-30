"use client";
import { GlossaryFeedback } from "./GlossaryFeedback";
import { useCallback, useEffect, useState } from "react";
import {
  DefinitionList,
  DefinitionRow,
} from "@/components/common/DefinitionList";
import { Icon } from "@/components/common/Icon";
import { StateCard } from "@/components/common/StateCard";
import { ExpandIndicator } from "@/components/common/ExpandButton";
import { PublicPill } from "@/components/common/PublicTokens";
import { SmartLink } from "@/components/common/SmartLink";
import { GlossaryUsageDisclosure } from "@/components/glossary/GlossaryUsageDisclosure";
import { PageHeader } from "@/components/layout/PageHeader";
import { TranslationCredits } from "./TranslationCredits";
import type { PublicTranslationCredit } from "@/data/content/translationCredits";
import {
  PublicContentShell,
  PublicSectionHeading,
} from "@/components/layout/PublicPagePrimitives";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { focusRingClassName } from "@/components/ui/surface";
import {
  GLOSSARY_CATEGORIES,
  OTHER_CATEGORY,
  categoryForKind,
} from "@/lib/glossary/glossaryCategories";
import { glossaryMarkdownHref, glossaryJsonHref } from "@/lib/glossary/glossaryMachineAccess";
import { useT } from "@/i18n/client";
import { cn } from "@/lib/utils";
import {
  glossaryDisplaySections,
  glossarySearchText,
  needsHumanReview,
  PUBLIC_GLOSSARY_PROVENANCES,
  type glossaryLanguages,
  type PublicGlossaryEntry,
  type PublicGlossaryProvenance,
} from "./languageGlossary";

const STATUS_MESSAGE: Record<PublicGlossaryProvenance, string> = {
  human_review: "languageGlossary.status.human_review",
  machine_suggestion: "languageGlossary.status.machine_suggestion",
  legacy_unverified: "languageGlossary.status.legacy_unverified",
  missing: "languageGlossary.status.missing",
};

type EntriesLoad = "loading" | "ready" | "error";

function useGlossaryEntries(
  locale: string,
  initialEntries: PublicGlossaryEntry[],
  complete: boolean,
) {
  const [entries, setEntries] = useState(initialEntries);
  const [load, setLoad] = useState<EntriesLoad>(complete ? "ready" : "loading");
  const fetchEntries = useCallback(async () => {
    setLoad("loading");
    try {
      const response = await fetch(
        `/glossary-page.json?${new URLSearchParams({ locale })}`,
      );
      if (!response.ok) throw new Error("Glossary request failed");
      const body: { entries: PublicGlossaryEntry[] } = await response.json();
      setEntries(body.entries);
      setLoad("ready");
    } catch {
      setLoad("error");
    }
  }, [locale]);
  useEffect(() => {
    if (!complete) void fetchEntries();
  }, [complete, fetchEntries]);
  return { entries, load, retry: fetchEntries };
}

export function LanguageGlossaryPage({
  language,
  initialEntries,
  complete,
  total: initialTotal,
  checked: initialChecked,
  credits = [],
  reference = false,
}: {
  reference?: boolean;
  language: (typeof glossaryLanguages)[number];
  initialEntries: PublicGlossaryEntry[];
  complete: boolean;
  total: number;
  checked: number;
  credits?: readonly PublicTranslationCredit[];
}) {
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("all");
  const [status, setStatus] = useState<PublicGlossaryProvenance | "all">("all");
  const [openTerm, setOpenTerm] = useState<string | null>(null);
  const t = useT();
  const { entries, load, retry } = useGlossaryEntries(
    language.code,
    initialEntries,
    complete,
  );
  const loaded = load === "ready";
  const total = loaded ? entries.length : initialTotal;
  const checked = loaded
    ? entries.filter((entry) => !needsHumanReview(entry)).length
    : initialChecked;
  const query = search.trim().toLocaleLowerCase(language.code);
  const visible = entries.filter(
    (entry) =>
      (category === "all" || categoryForKind(entry.kind).id === category) &&
      (status === "all" || entry.provenance === status) &&
      glossarySearchText(entry)
        .toLocaleLowerCase(language.code)
        .includes(query),
  );
  const sections = glossaryDisplaySections(visible, reference).map(
    (section) => ({ ...section, title: t(section.label) }),
  );
  return (
    <PublicContentShell focusTarget width="standard">
      <PageHeader
        title={t("Glossary")}
        mobileTitleLayout="wrap"
        description={
          reference
            ? t(
                "The fixed vocabulary of this site: what each term means here and, on a translated mirror, how it is rendered.",
              )
            : t(
                "Help translate dose.wiki. Click any term to suggest a translation. A person reviews every suggestion before anything changes.",
              )
        }
      />
      <p className="theme-text-secondary mb-6">
        {!reference ? (
          <>
            <bdi lang={language.code} dir={language.direction}>
              {language.nativeName}
            </bdi>
            {" · "}
          </>
        ) : null}
        <SmartLink className="underline" href="/glossary/languages">
          {t("All glossaries")}
        </SmartLink>
      </p>
      <p data-glossary-machine-access className="theme-text-muted mb-6 text-sm">
        {t("Machine-readable copy for AI agents and scripts:")}{" "}
        <a
          className="underline"
          type="text/markdown"
          href={glossaryMarkdownHref(language.code)}
        >
          Markdown
        </a>
        {" · "}
        <a
          className="underline"
          type="application/json"
          href={glossaryJsonHref(language.code)}
        >
          JSON
        </a>
      </p>
      <ContributeCallout reference={reference} />
      <TranslationCredits
        className="mb-8"
        title={t("translationCredits.title")}
        credits={credits}
      />
      {!reference ? (
        <div className="mb-8 space-y-2">
          <p className="theme-text-primary font-semibold">
            {t("{{checked}} of {{total}} terms checked by a person", {
              checked,
              total,
            })}
            {total > checked
              ? ` · ${t("{{count}} need help", { count: total - checked })}`
              : ""}
          </p>
          <div
            role="progressbar"
            aria-label={t("Terms checked by a person")}
            aria-valuemin={0}
            aria-valuemax={total}
            aria-valuenow={checked}
            className="bg-dose-border h-1.5 overflow-hidden rounded-full"
          >
            <div
              className="bg-dose-accent-strong h-full rounded-full"
              style={{
                width: `${total ? (checked / total) * 100 : 0}%`,
              }}
            />
          </div>
        </div>
      ) : null}
      <div className="mb-8 grid gap-4 sm:grid-cols-3">
        <div>
          <Label htmlFor="glossary-search">{t("Search terms")}</Label>
          <Input
            id="glossary-search"
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </div>
        <div>
          <Label htmlFor="glossary-category">{t("Category")}</Label>
          <Select value={category} onValueChange={setCategory}>
            <SelectTrigger id="glossary-category">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{t("All categories")}</SelectItem>
              {[...GLOSSARY_CATEGORIES, OTHER_CATEGORY].map((item) => (
                <SelectItem key={item.id} value={item.id}>
                  {t(item.label)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        {!reference ? (
          <div>
            <Label htmlFor="glossary-status">
              {t("languageGlossary.status.filter")}
            </Label>
            <Select
              value={status}
              onValueChange={(value) =>
                setStatus(value as PublicGlossaryProvenance | "all")
              }
            >
              <SelectTrigger id="glossary-status">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">
                  {t("languageGlossary.status.all")}
                </SelectItem>
                {PUBLIC_GLOSSARY_PROVENANCES.map((item) => (
                  <SelectItem key={item} value={item}>
                    {t(STATUS_MESSAGE[item])}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        ) : null}
      </div>
      <p role="status" className="theme-text-muted mb-6 text-sm">
        {load === "loading"
          ? t("Loading all {{count}} terms...", { count: total })
          : visible.length
            ? t("{{count}} terms", { count: visible.length })
            : t("No terms match your search.")}
      </p>
      {load === "error" ? (
        <div role="alert" className="mb-6 space-y-2 text-sm">
          <p className="theme-text-primary">
            {t("The full term list could not be loaded.")}
          </p>
          <Button type="button" variant="outline" size="xs" onClick={() => void retry()}>
            {t("Try again")}
          </Button>
        </div>
      ) : null}
      {!total ? (
        <StateCard
          icon="lucide:book-open-text"
          tone="neutral"
          align="center"
          compact
          title={t("No glossary entries yet")}
          description={t(
            "Definitions are written in the editor and appear here once the first one is saved.",
          )}
        />
      ) : null}
      <div className="space-y-12">
        {sections.map((section) =>
          section.rows.length ? (
            <section key={section.id} id={section.id} className="space-y-6">
              <PublicSectionHeading title={section.title} />
              <DefinitionList className="divide-y divide-dose-border">
                {section.rows.map((entry) => (
                  <TermRow
                    key={entry.term}
                    entry={entry}
                    reference={reference}
                    language={language}
                    open={openTerm === entry.term}
                    onToggle={() =>
                      setOpenTerm((current) =>
                        current === entry.term ? null : entry.term,
                      )
                    }
                  />
                ))}
              </DefinitionList>
            </section>
          ) : null,
        )}
      </div>
    </PublicContentShell>
  );
}

function ContributeCallout({ reference }: { reference: boolean }) {
  const t = useT();
  return (
    <div
      data-glossary-contribute
      className="mb-8 flex items-start gap-3 rounded-card border border-dose-accent/35 bg-dose-accent/10 p-4 sm:p-5"
    >
      <Icon
        icon="lucide:languages"
        size={20}
        className="theme-icon-accent mt-0.5 shrink-0"
      />
      <div className="space-y-1">
        <p className="theme-text-primary font-semibold">
          {reference
            ? t("Help translate dose.wiki")
            : t("Help improve these translations")}
        </p>
        <p className="theme-text-secondary text-sm leading-6">
          {reference ? (
            <>
              {t(
                "This page is the English reference. Open a language glossary and tap the suggest button on any term to propose a translation. A person reviews every suggestion before anything changes.",
              )}{" "}
              <SmartLink className="underline" href="/glossary/languages">
                {t("All glossaries")}
              </SmartLink>
            </>
          ) : (
            t(
              "See a wording that could be better? Tap the suggest button on any term to propose a fix. A person reviews every suggestion before anything changes.",
            )
          )}
        </p>
      </div>
    </div>
  );
}

function TermRow({
  entry,
  reference,
  language,
  open,
  onToggle,
}: {
  entry: PublicGlossaryEntry;
  reference: boolean;
  language: (typeof glossaryLanguages)[number];
  open: boolean;
  onToggle: () => void;
}) {
  const t = useT();
  const TermControl = reference ? "span" : "button";
  const panelId = `glossary-suggest-${encodeURIComponent(entry.term)}`;
  return (
    <DefinitionRow
      semantic
      term={
        <TermControl
          {...(!reference
            ? {
                type: "button" as const,
                "aria-expanded": open,
                "aria-controls": open ? panelId : undefined,
                onClick: onToggle,
              }
            : {})}
          className={cn(
            "group -mx-2 flex w-[calc(100%+1rem)] flex-col items-start gap-0.5 rounded-control px-2 py-1.5 text-left transition-colors hover:bg-dose-surface-muted/60",
            focusRingClassName,
          )}
        >
          <span className="flex w-full items-start justify-between gap-2">
            <span>
              <span lang="en" className="theme-text-primary font-semibold">
                {entry.term}
              </span>{" "}
              {entry.target ? (
                <bdi
                  lang={language.code}
                  dir={language.direction}
                  className="theme-text-secondary"
                >
                  {entry.target}
                </bdi>
              ) : null}
            </span>
            {!reference ? (
              <ExpandIndicator isExpanded={open} className="mt-1 shrink-0" />
            ) : null}
          </span>
          {entry.target && entry.variants.length ? (
            <span className="theme-text-muted text-sm leading-5">
              {t("Also written")}{" "}
              <bdi
                lang={language.code}
                dir={language.direction}
                className="theme-text-secondary"
              >
                {entry.variants.join(" · ")}
              </bdi>
            </span>
          ) : null}
          {!reference ? (
            <span className="type-chip-label mt-0.5 inline-flex h-6 items-center gap-1.5 rounded-full border border-dose-accent/35 bg-dose-accent/10 px-2.5 text-dose-accent-strong transition-colors group-hover:border-dose-accent-strong group-hover:bg-dose-accent/20">
              <Icon
                icon="lucide:message-square-plus"
                size={12}
                className="shrink-0"
              />
              {entry.target
                ? t("languageGlossary.suggest.better")
                : t("Suggest a translation")}
            </span>
          ) : null}
        </TermControl>
      }
      termClassName="text-base leading-6"
      bodyClassName="space-y-2"
    >
      {entry.gloss ? (
        <p lang="en" className="theme-text-secondary text-sm leading-6">
          {entry.gloss}
        </p>
      ) : null}
      {entry.usageNote ? (
        <div className="space-y-0.5">
          <p className="theme-text-faint type-meta-label">
            {t("Translators' note")}
          </p>
          <p
            lang={language.code}
            dir={language.direction}
            className="theme-text-muted text-sm leading-6"
          >
            {entry.usageNote}
          </p>
        </div>
      ) : null}
      {entry.reference ? (
        <div className="space-y-0.5">
          <p className="theme-text-faint type-meta-label">
            {t("languageGlossary.reference")}
          </p>
          <p
            dir="auto"
            className="theme-text-muted text-sm leading-6 break-words"
          >
            {entry.reference}
          </p>
        </div>
      ) : null}
      {entry.example ? (
        <figure className="border-dose-border space-y-1 border-l-2 pl-3 text-sm leading-6">
          <blockquote lang="en" className="theme-text-secondary">
            {entry.example.english}
          </blockquote>
          <blockquote
            lang={language.code}
            dir={language.direction}
            className="theme-text-secondary"
          >
            {entry.example.target}
          </blockquote>
          <figcaption>
            <SmartLink
              className="theme-text-muted underline"
              href={entry.example.href}
            >
              {t("languageGlossary.example.source")}
            </SmartLink>
          </figcaption>
        </figure>
      ) : null}
      <div className="flex flex-wrap items-center gap-3">
        {!reference ? (
          <PublicPill
            size="sm"
            tone={entry.provenance === "human_review" ? "success" : "danger"}
          >
            {t(STATUS_MESSAGE[entry.provenance])}
          </PublicPill>
        ) : null}
        <PublicPill size="sm">
          {t(categoryForKind(entry.kind).label)}
        </PublicPill>
        <GlossaryUsageDisclosure term={entry.term} kind={entry.kind} />
      </div>
      {!reference && open && entry.version ? (
        <div id={panelId}>
          <GlossaryFeedback
            key={entry.version}
            locale={language.code}
            entry={entry}
          />
        </div>
      ) : null}
    </DefinitionRow>
  );
}
