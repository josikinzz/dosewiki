"use client";

import { useLayoutEffect, useRef, useState, type FormEvent, type ReactNode } from "react";

import { Icon } from "@/components/common/Icon";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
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
import { Textarea } from "@/components/ui/textarea";
import { msg, useT } from "@/i18n/client";
import {
  ARTICLE_FEEDBACK_CATEGORIES,
  ARTICLE_FEEDBACK_CATEGORY_LABELS,
  ARTICLE_FEEDBACK_DETAILS_MAX_LENGTH,
  ARTICLE_FEEDBACK_IMPORTANCES,
  ARTICLE_FEEDBACK_IMPORTANCE_LABELS,
  type ArticleFeedbackCategory,
  type ArticleFeedbackImportance,
} from "@/features/article/feedback/articleFeedback";
import { createInitialDraft, type FeedbackDraft, type SubmissionState } from "./feedbackDraft";

const feedbackSelectClassName =
  "h-auto min-h-11 py-2 text-start [&>span]:whitespace-normal [&>span]:wrap-anywhere";

type FeedbackFieldName = "category" | "importance" | "details" | "source" | "email";

// The server reports validation problems as sentences; match each to the field
// it names so that field can point at the error text.
const FIELD_ERROR_PATTERNS: ReadonlyArray<[FeedbackFieldName, RegExp]> = [
  ["category", /kind of feedback/i],
  ["importance", /how important/i],
  ["details", /^details/i],
  ["source", /source url/i],
  ["email", /email/i],
];

function invalidFields(details: readonly string[]): ReadonlySet<FeedbackFieldName> {
  return new Set(FIELD_ERROR_PATTERNS
    .filter(([, pattern]) => details.some((detail) => pattern.test(detail)))
    .map(([field]) => field));
}

const sentences = (parts: readonly string[]) =>
  parts.map((part) => part.trim()).filter(Boolean).map((part) => (/[.!?。！？]$/.test(part) ? part : `${part}.`)).join(" ");

export interface FeedbackFormProps {
  draft: FeedbackDraft;
  state: SubmissionState;
  fieldPrefix: string;
  setField: <K extends keyof FeedbackDraft>(field: K, value: FeedbackDraft[K]) => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  onCancel: () => void;
}

export function FeedbackForm({
  draft,
  state,
  fieldPrefix,
  setField,
  onSubmit,
  onCancel,
}: FeedbackFormProps) {
  const t = useT();
  const categoryRef = useRef<HTMLButtonElement>(null);
  const errorId = `${fieldPrefix}-error`;
  const invalid = state.kind === "error" ? invalidFields(state.details) : new Set<FeedbackFieldName>();
  const fieldErrorProps = (field: FeedbackFieldName) =>
    invalid.has(field) ? { "aria-invalid": true, "aria-describedby": errorId } : {};
  // The form loads on demand, so the first field only exists once it mounts.
  useLayoutEffect(() => {
    categoryRef.current?.focus();
  }, []);

  return (
<form className="theme-reveal-enter max-w-2xl space-y-5" onSubmit={onSubmit}>
  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
    <FeedbackField id={`${fieldPrefix}-category`} label={t("What kind of feedback?")}>
      <Select
        value={draft.category}
        onValueChange={(value) => setField("category", value as ArticleFeedbackCategory)}
      >
        <SelectTrigger ref={categoryRef} id={`${fieldPrefix}-category`} className={feedbackSelectClassName} {...fieldErrorProps("category")}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {ARTICLE_FEEDBACK_CATEGORIES.map((category) => (
            <SelectItem key={category} value={category}>
              {t(ARTICLE_FEEDBACK_CATEGORY_LABELS[category])}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </FeedbackField>

    <FeedbackField id={`${fieldPrefix}-importance`} label={t("How urgent is it?")}>
      <Select
        value={draft.importance}
        onValueChange={(value) => setField("importance", value as ArticleFeedbackImportance)}
      >
        <SelectTrigger id={`${fieldPrefix}-importance`} className={feedbackSelectClassName} {...fieldErrorProps("importance")}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {ARTICLE_FEEDBACK_IMPORTANCES.map((importance) => (
            <SelectItem key={importance} value={importance}>
              {t(ARTICLE_FEEDBACK_IMPORTANCE_LABELS[importance])}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </FeedbackField>
  </div>

  <FeedbackField id={`${fieldPrefix}-details`} label={t("Details")} required>
    <Textarea
      id={`${fieldPrefix}-details`}
      {...fieldErrorProps("details")}
      value={draft.details}
      rows={4}
      required
      maxLength={ARTICLE_FEEDBACK_DETAILS_MAX_LENGTH}
      placeholder={t("What should change, and why? Point at the section if you can.")}
      onChange={(event) => setField("details", event.target.value)}
    />
    <p className="theme-text-faint text-right text-xs">
      {draft.details.length} / {ARTICLE_FEEDBACK_DETAILS_MAX_LENGTH}
    </p>
  </FeedbackField>

  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
    <FeedbackField id={`${fieldPrefix}-source`} label={t("Source link (optional)")}>
      <Input
        id={`${fieldPrefix}-source`}
        {...fieldErrorProps("source")}
        type="url"
        value={draft.source_url}
        autoComplete="url"
        placeholder={t("https://… (study, PubMed, label)")}
        onChange={(event) => setField("source_url", event.target.value)}
      />
    </FeedbackField>

    <FeedbackField id={`${fieldPrefix}-email`} label={t("Email (optional, for a reply)")}>
      <Input
        id={`${fieldPrefix}-email`}
        {...fieldErrorProps("email")}
        type="email"
        value={draft.contact_email}
        autoComplete="email"
        placeholder="you@example.com"
        onChange={(event) => setField("contact_email", event.target.value)}
      />
    </FeedbackField>
  </div>

  <div className="absolute left-[-10000px] top-auto h-px w-px overflow-hidden" aria-hidden="true">
    <label htmlFor={`${fieldPrefix}-website`}>{t("Website")}</label>
    <input
      id={`${fieldPrefix}-website`}
      name="website"
      tabIndex={-1}
      autoComplete="off"
      value={draft.website}
      onChange={(event) => setField("website", event.target.value)}
    />
  </div>

  {state.kind === "error" ? (
    <Alert variant="destructive" role="none">
      <Icon icon="lucide:circle-alert" size={18} />
      <AlertTitle>{t("Feedback not sent")}</AlertTitle>
      <AlertDescription id={errorId}>
        <p>{t(state.message)}</p>
        {state.details.length > 0 ? (
          <ul className="mt-2 list-disc space-y-1 pl-5">
            {state.details.map((detail) => (
              <li key={detail}>{t(detail)}</li>
            ))}
          </ul>
        ) : null}
      </AlertDescription>
    </Alert>
  ) : null}

  <div className="flex flex-wrap items-center gap-3">
    {/* Always mounted so each failure is announced; the visible alert above stays silent. */}
    <div role="alert" className="sr-only">
      {state.kind === "error"
        ? sentences([t("Feedback not sent"), t(state.message), ...state.details.map((detail) => t(detail))])
        : ""}
    </div>
    <Button type="submit" variant="accent" disabled={state.kind === "submitting"} aria-busy={state.kind === "submitting"}>
      {state.kind === "submitting" ? (
        <Icon icon="lucide:loader-circle" className="animate-spin motion-reduce:animate-none" size={16} />
      ) : (
        <Icon icon="lucide:send" size={16} />
      )}
      <span className="grid">
        <span aria-hidden="true" className="invisible col-start-1 row-start-1">{t("Send feedback")}</span>
        <span aria-hidden="true" className="invisible col-start-1 row-start-1">{t("Sending")}</span>
        <span className="col-start-1 row-start-1" aria-live="polite">
          {state.kind === "submitting" ? t("Sending") : t("Send feedback")}
        </span>
      </span>
    </Button>
    <Button type="button" variant="outline" onClick={onCancel} disabled={state.kind === "submitting"}>
      {t("Cancel")}
    </Button>
  </div>
</form>
  );
}

function FeedbackField({
  children,
  id,
  label,
  required = false,
}: {
  children: ReactNode;
  id: string;
  label: string;
  required?: boolean;
}) {
  return (
    <div className="min-w-0 space-y-2">
      <Label htmlFor={id} className="flex items-center gap-2">
        {label}
        {required ? (
          <span aria-hidden="true" className="theme-danger-text-strong">
            *
          </span>
        ) : null}
      </Label>
      {children}
    </div>
  );
}

// Keep the draft between opens, but only load the form and its submission
// logic when a reader asks for it.
export function FeedbackPanel({ substanceSlug, substanceTitle, fieldPrefix, open, sent, onClose }: {
  substanceSlug: string;
  substanceTitle: string;
  fieldPrefix: string;
  open: boolean;
  sent: boolean;
  onClose: (success: boolean) => void;
}) {
  const t = useT();
  const [draft, setDraft] = useState(createInitialDraft);
  const [state, setState] = useState<SubmissionState>({ kind: "idle" });

  const setField = <K extends keyof FeedbackDraft>(
    field: K,
    value: FeedbackDraft[K],
  ) => {
    setDraft((current) => ({ ...current, [field]: value }));
  };

  const closeForm = () => {
    onClose(false);
    setState({ kind: "idle" });
  };

  const submitFeedback = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setState({ kind: "submitting" });

    try {
      const response = await fetch("/api/article-feedback", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          substance_slug: substanceSlug,
          substance_title: substanceTitle,
          category: draft.category,
          importance: draft.importance,
          details: draft.details,
          source_url: draft.source_url,
          contact_email: draft.contact_email,
          website: draft.website,
        }),
      });
      const body = (await response.json().catch(() => ({}))) as {
        error?: string;
        errors?: string[];
      };

      if (!response.ok) {
        setState({
          kind: "error",
          message: body.error ?? msg("Unable to send feedback right now."),
          details: Array.isArray(body.errors) ? body.errors : [],
        });
        return;
      }

      setDraft(createInitialDraft());
      setState({ kind: "idle" });
      onClose(true);
    } catch (error) {
      setState({
        kind: "error",
        message:
          error instanceof Error
            ? error.message
            : msg("Unable to send feedback right now."),
        details: [],
      });
    }
  };

  if (sent) {
    return (
      <Alert
        variant="success"
        role="none"
        className="theme-feedback-enter"
      >
        <Icon icon="lucide:check" size={18} />
        <AlertTitle>{t("Feedback received")}</AlertTitle>
        <AlertDescription>
          {t("Thanks! Your note is in the private editor queue.")}
        </AlertDescription>
      </Alert>
    );
  }
  return open ? (
    <FeedbackForm
      draft={draft}
      state={state}
      fieldPrefix={fieldPrefix}
      setField={setField}
      onSubmit={submitFeedback}
      onCancel={closeForm}
    />
  ) : null;
}
