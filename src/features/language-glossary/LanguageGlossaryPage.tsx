"use client";
import { GlossaryFeedback } from "./GlossaryFeedback";
import {
  memo,
  useCallback,
  useDeferredValue,
  useEffect,
  useMemo,
  useState,
} from "react";
import { ExpandIndicator } from "@/components/common/ExpandButton";
import { Icon } from "@/components/common/Icon";
import { StateCard } from "@/components/common/StateCard";
import { SmartLink } from "@/components/common/SmartLink";
import { proseLinkClassName } from "@/components/common/ProseLink";
import { isEffectIndex } from "@/config/siteFlavor";
import { GlossaryUsageToggle } from "@/components/glossary/GlossaryUsageDisclosure";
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
import {
  GLOSSARY_CATEGORIES,
  OTHER_CATEGORY,
  categoryForKind,
} from "@/lib/glossary/glossaryCategories";
import { glossaryMarkdownHref, glossaryJsonHref } from "@/lib/glossary/glossaryMachineAccess";
import { glossaryExamplesHref } from "@/lib/glossary/glossaryPageData.mjs";
import { useT } from "@/i18n/client";
import {
  glossarySearchText,
  glossarySections,
  glossaryTermAnchors,
  needsHumanReview,
  PUBLIC_GLOSSARY_PROVENANCES,
  unpackGlossary,
  type GlossaryExample,
  type glossaryLanguages,
  type PackedGlossary,
  type PublicGlossaryEntry,
  type PublicGlossaryProvenance,
} from "./languageGlossary";
import styles from "./LanguageGlossaryPage.module.css";

const STATUS_MESSAGE: Record<PublicGlossaryProvenance, string> = {
  human_review: "languageGlossary.status.human_review",
  machine_suggestion: "languageGlossary.status.machine_suggestion",
  legacy_unverified: "languageGlossary.status.legacy_unverified",
  missing: "languageGlossary.status.missing",
};

const USAGE_LABEL_ID = "glossary-usage-label";

const BADGE_TONE: Record<PublicGlossaryProvenance, string> = {
  human_review: "g",
  machine_suggestion: "r",
  legacy_unverified: "r",
  missing: "r",
};

type ExamplesLoad = "idle" | "loading" | "ready" | "error";
type GlossaryStatusFilter = PublicGlossaryProvenance | "all" | "needs-review";

function useGlossaryExamples(locale: string, enabled: boolean) {
  const [examples, setExamples] = useState<Readonly<Record<string, GlossaryExample>>>({});
  const [load, setLoad] = useState<ExamplesLoad>(enabled ? "loading" : "idle");
  const fetchExamples = useCallback(async () => {
    setLoad("loading");
    try {
      const response = await fetch(glossaryExamplesHref(locale));
      if (!response.ok) throw new Error("Glossary examples request failed");
      const body: { examples?: Record<string, GlossaryExample> | null } = await response.json();
      if (!body.examples) throw new Error("Glossary examples response was empty");
      setExamples(body.examples);
      setLoad("ready");
    } catch {
      setLoad("error");
    }
  }, [locale]);
  useEffect(() => {
    if (enabled) void fetchExamples();
  }, [enabled, fetchExamples]);
  return { examples, load, retry: fetchExamples };
}

export function LanguageGlossaryPage({
  language,
  entries: packedEntries,
  credits = [],
  reference = false,
}: {
  reference?: boolean;
  language: (typeof glossaryLanguages)[number];
  entries: PackedGlossary;
  credits?: readonly PublicTranslationCredit[];
}) {
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("all");
  const [status, setStatus] = useState<GlossaryStatusFilter>("all");
  const [openTerm, setOpenTerm] = useState<string | null>(null);
  const t = useT();
  const entries = useMemo(() => unpackGlossary(packedEntries), [packedEntries]);
  const anchors = useMemo(() => glossaryTermAnchors(entries.map((entry) => entry.term)), [entries]);
  const searchTexts = useMemo(
    () => entries.map((entry) => glossarySearchText(entry).toLocaleLowerCase(language.code)),
    [entries, language.code],
  );
  const { examples, load, retry } = useGlossaryExamples(language.code, !reference);
  const total = entries.length;
  const checked = useMemo(
    () => entries.filter((entry) => !needsHumanReview(entry)).length,
    [entries],
  );
  const onToggle = useCallback(
    (term: string) => setOpenTerm((current) => (current === term ? null : term)),
    [],
  );
  // The page owns every row's usage state, so a closed row holds none.
  const [openUsage, setOpenUsage] = useState<ReadonlySet<string>>(() => new Set());
  const onToggleUsage = useCallback(
    (term: string) =>
      setOpenUsage((current) => {
        const next = new Set(current);
        if (!next.delete(term)) next.add(term);
        return next;
      }),
    [],
  );
  const deferredSearch = useDeferredValue(search);
  const query = deferredSearch.trim().toLocaleLowerCase(language.code);
  const visible = useMemo(
    () =>
      entries.filter(
        (entry, index) =>
          (category === "all" || categoryForKind(entry.kind).id === category) &&
          (status === "all" || (status === "needs-review" ? needsHumanReview(entry) : entry.provenance === status)) &&
          searchTexts[index].includes(query),
      ),
    [entries, searchTexts, category, status, query],
  );
  const sections = glossarySections(visible, reference).map(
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
                "What the terms on this site mean.",
              )
            : t(
                "Help translate dose.wiki. Click any term to suggest a translation. A person reviews every suggestion before anything changes.",
              )
        }
      />
      {!reference ? (
        <p className="theme-text-secondary mb-6">
          <bdi lang={language.code} dir={language.direction}>
            {language.nativeName}
          </bdi>
          {" · "}
          <SmartLink className={proseLinkClassName} href="/glossary/languages">
            {t("All glossaries")}
          </SmartLink>
        </p>
      ) : null}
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
            placeholder={t("Search {{count}} terms", { count: total })}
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
                setStatus(value as GlossaryStatusFilter)
              }
            >
              <SelectTrigger id="glossary-status">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">
                  {t("languageGlossary.status.all")}
                </SelectItem>
                <SelectItem value="needs-review">
                  {t("Needs a person")}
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
      <div className="theme-text-muted mb-6 flex flex-wrap justify-between gap-x-6 gap-y-1 text-sm">
        <p role="status">
          {visible.length
            ? t("{{count}} terms", { count: visible.length })
            : t("No terms match your search.")}
        </p>
        <p data-glossary-machine-access>
          {t("Download:")}{" "}
          <a
            className={proseLinkClassName}
            type="text/markdown"
            href={glossaryMarkdownHref(language.code)}
          >
            Markdown
          </a>
          {" · "}
          <a
            className={proseLinkClassName}
            type="application/json"
            href={glossaryJsonHref(language.code)}
          >
            JSON
          </a>
        </p>
      </div>
      {load === "error" ? (
        <div role="alert" className="mb-6 space-y-2 text-sm">
          <p className="theme-text-primary">
            {t("Example sentences could not be loaded.")}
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
      <span id={USAGE_LABEL_ID} hidden>
        {t("Where it is used")}
      </span>
      <div className="space-y-12">
        {sections.map((section) =>
          section.rows.length ? (
            <section key={section.id} id={section.id} className="space-y-6">
              <PublicSectionHeading title={section.title} />
              <dl className={styles.list}>
                {section.rows.map((entry) => (
                  <TermRow
                    key={entry.term}
                    entry={entry}
                    anchor={anchors.get(entry.term)}
                    example={examples[entry.term] ?? null}
                    reference={reference}
                    language={language}
                    open={openTerm === entry.term}
                    onToggle={onToggle}
                    usageOpen={openUsage.has(entry.term)}
                    onToggleUsage={onToggleUsage}
                  />
                ))}
              </dl>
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
            ? t(isEffectIndex() ? "Help translate these terms" : "Help translate dose.wiki")
            : t("Help improve these translations")}
        </p>
        <p className="theme-text-secondary text-sm leading-6">
          {reference ? (
            <>
              {t(
                "This page is the English reference. Open a language glossary and tap the suggest button on any term to propose a translation. A person reviews every suggestion before anything changes.",
              )}{" "}
              <SmartLink className={proseLinkClassName} href="/glossary/languages">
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

const TermRow = memo(function TermRow({
  entry,
  anchor,
  example,
  reference,
  language,
  open,
  onToggle,
  usageOpen,
  onToggleUsage,
}: {
  entry: PublicGlossaryEntry;
  anchor: string | undefined;
  example: GlossaryExample | null;
  reference: boolean;
  language: (typeof glossaryLanguages)[number];
  open: boolean;
  onToggle: (term: string) => void;
  usageOpen: boolean;
  onToggleUsage: (term: string) => void;
}) {
  const t = useT();
  const english = reference ? undefined : "en";
  const panelId = `glossary-suggest-${encodeURIComponent(entry.term)}`;
  return (
    <div>
      <dt>
        {reference ? (
          <span>
            <b id={anchor}>{entry.term}</b>
          </span>
        ) : (
          <button
            aria-expanded={open}
            aria-controls={open ? panelId : undefined}
            onClick={() => onToggle(entry.term)}
          >
            <span>
              <b id={anchor} lang={english}>
                {entry.term}
              </b>
              {entry.target ? (
                <>
                  {" "}
                  <bdi>{entry.target}</bdi>
                </>
              ) : null}
            </span>
            {entry.target && entry.variants.length ? (
              <small>
                {t("Also written")} <bdi>{entry.variants.join(" · ")}</bdi>
              </small>
            ) : null}
            <ExpandIndicator isExpanded={open} className="absolute end-2 top-2.5" />
            <span>
              <Icon icon="lucide:message-square-plus" size={14} className="shrink-0" />
              {entry.target
                ? t("languageGlossary.suggest.better")
                : t("Suggest a translation")}
            </span>
          </button>
        )}
      </dt>
      <dd>
        {entry.gloss ? <p lang={english}>{entry.gloss}</p> : null}
        {entry.usageNote ? (
          <p data-label="">
            <span>{t("Translators' note")}</span>
            <span>{entry.usageNote}</span>
          </p>
        ) : null}
        {entry.reference ? (
          <p data-label="">
            <span>{t("languageGlossary.reference")}</span>
            <span dir="auto">{entry.reference}</span>
          </p>
        ) : null}
        {example ? (
          <figure>
            <blockquote lang="en">{example.english}</blockquote>
            <blockquote>{example.target}</blockquote>
            <figcaption>
              <SmartLink href={example.href}>
                {t("languageGlossary.example.source")}
              </SmartLink>
            </figcaption>
          </figure>
        ) : null}
        {!reference ? (
          <div>
            <span data-tone={BADGE_TONE[entry.provenance]}>
              {t(STATUS_MESSAGE[entry.provenance])}
            </span>
            <span>{t(categoryForKind(entry.kind).label)}</span>
          </div>
        ) : null}
        <GlossaryUsageToggle
          term={entry.term}
          kind={entry.kind}
          labelledBy={anchor ? `${USAGE_LABEL_ID} ${anchor}` : USAGE_LABEL_ID}
          expanded={usageOpen}
          onToggle={onToggleUsage}
        />
        {!reference && open && entry.version ? (
          <div id={panelId}>
            <GlossaryFeedback
              key={entry.version}
              locale={language.code}
              entry={entry}
            />
          </div>
        ) : null}
      </dd>
    </div>
  );
});
