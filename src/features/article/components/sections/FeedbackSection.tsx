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
import { useT } from "@/i18n/client";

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

  const [introBefore, introAfter] = t(
    "Spotted a mistake, an outdated claim, or something missing from the {{substance}} article? Send the editors a private note. Feedback lands in a moderation queue and is never shown on the site.",
  ).split("{{substance}}");
  const [generalBefore, generalAfter] = t(
    "Wish to give generalised feedback? You can do so {{here}}.",
  ).split("{{here}}");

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

      <Button
        ref={triggerRef}
        type="button"
        variant="glass"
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
      <p className="theme-text-faint text-sm">
        {generalBefore}
        <SmartLink href="/about/feedback" className={proseLinkClassName}>
          {t("here")}
        </SmartLink>
        {generalAfter}
      </p>
    </ArticleSection>
  );
}
