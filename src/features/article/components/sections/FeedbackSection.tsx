"use client";

import {
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import dynamic from "next/dynamic";
import { SmartLink } from "@/components/common/SmartLink";

import { proseLinkClassName } from "@/components/common/ProseLink";
import { ArticleSection } from "@/components/common/ArticleSection";
import { Icon } from "@/components/common/Icon";
import { ExpandIndicator } from "@/components/common/ExpandButton";
import { Button } from "@/components/ui/button";
import { getPublicFeedbackCountForSubstance } from "@/data/feedback/publicFeedbackLog";
import { useT } from "@/i18n/client";
import { publicHref } from "@/utils/publicHref";

const FeedbackPanel = dynamic(
  () => import("./FeedbackForm").then((module) => module.FeedbackPanel),
  { ssr: false },
);

interface FeedbackSectionProps {
  substanceTitle: string;
  substanceSlug: string;
}

export function FeedbackSection({
  substanceTitle,
  substanceSlug,
}: FeedbackSectionProps) {
  const [open, setOpen] = useState(false);
  const [hasOpened, setHasOpened] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const [sent, setSent] = useState(false);

  useLayoutEffect(() => {
    if (!open && hasOpened) triggerRef.current?.focus();
  }, [open, hasOpened]);
  const fieldPrefix = useId();
  const t = useT();
  const loggedFeedbackCount = getPublicFeedbackCountForSubstance(substanceSlug);

  const [introBefore, introAfter] = t(
    "Spotted a mistake, an outdated claim, or something missing from the {{substance}} article? Send the editors a private note. Raw submissions stay private; short anonymized summaries of resolved issues may appear in our public feedback log.",
  ).split("{{substance}}");
  const [generalBefore, generalAfter] = t(
    "For feedback about the whole site, use the {{link}}.",
  ).split("{{link}}");

  return (
    <ArticleSection
      id="feedback"
      icon="lucide:message-square-plus"
      heading={t("Suggest an edit")}
    >
      <p className="theme-text-secondary text-sm leading-relaxed text-pretty wrap-anywhere">
        {introBefore}
        <span className="theme-text-primary font-medium">{substanceTitle}</span>
        {introAfter}
      </p>

      <div role="status" className="sr-only">
        {sent ? `${t("Feedback received")}. ${t("Thanks! Your note is in the private editor queue.")}` : ""}
      </div>
      <div id={`${fieldPrefix}-form`} hidden={!open && !sent}>
        {hasOpened && (
          <FeedbackPanel
            substanceSlug={substanceSlug}
            substanceTitle={substanceTitle}
            fieldPrefix={fieldPrefix}
            open={open}
            sent={sent}
            onClose={(success) => { setSent(success); setOpen(false); }}
          />
        )}
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <Button
          ref={triggerRef}
          type="button"
          variant="secondary" shape="pill"
          size="pill"
          className={open ? "hidden" : "h-auto min-h-8 max-w-full py-1.5 text-center whitespace-normal wrap-anywhere"}
          aria-expanded={open}
          aria-controls={`${fieldPrefix}-form`}
          onClick={() => {
            setSent(false);
            setHasOpened(true);
            setOpen(true);
          }}
        >
          <Icon icon="lucide:pencil-line" size={16} />
          {sent
            ? t("Send more feedback")
            : t("Report an issue or suggest an edit")}
          <ExpandIndicator isExpanded={open} />
        </Button>

        <SmartLink
          href={
            loggedFeedbackCount > 0
              ? publicHref.feedback(substanceSlug)
              : publicHref.feedback()
          }
          className="theme-button-boxed theme-focus-ring inline-flex min-h-8 items-center gap-1.5 rounded-full border border-[var(--theme-border-subtle)] [background:var(--theme-frosted-control-bg)] px-3 py-1.5 text-sm font-medium text-[var(--theme-text-secondary)] transition-colors hover:border-[var(--theme-accent-strong)] hover:text-[var(--theme-accent-strong)]"
        >
          <Icon icon="lucide:message-square-text" size={16} />
          {loggedFeedbackCount > 0
            ? loggedFeedbackCount === 1
              ? t("1 resolved feedback note for {{substance}}", {
                  substance: substanceTitle,
                })
              : t("{{count}} resolved feedback notes for {{substance}}", {
                  count: loggedFeedbackCount,
                  substance: substanceTitle,
                })
            : t("Browse public feedback log")}
          <Icon icon="lucide:arrow-right" size={14} />
        </SmartLink>
      </div>

      <p className="theme-text-faint text-sm">
        {generalBefore}
        <SmartLink href="/about/feedback" className={proseLinkClassName}>
          {t("feedback form")}
        </SmartLink>
        {generalAfter}
        {loggedFeedbackCount > 0 && (
          <>
            {" "}
            <SmartLink href={publicHref.feedback()} className={proseLinkClassName}>
              {t("See all sitewide feedback")}
            </SmartLink>
            .
          </>
        )}
      </p>
    </ArticleSection>
  );
}
