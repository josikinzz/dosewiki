"use client";

import { SmartLink } from "@/components/common/SmartLink";

import { Button } from "@/components/ui/button";
import { TOUCH_HALO_Y } from "@/components/ui/touchTargets";
import { useT } from "@/i18n/client";

const SECOND_LINK_CLASS = `${TOUCH_HALO_Y} theme-text-muted rounded-chip py-1 underline-offset-4 transition-colors hover:text-dose-text hover:underline theme-focus-ring`;

export function NotFoundBody({
  substancesHref,
  effectsHref,
  effectsLabel,
  reportsHref,
  reportsLabel,
  title,
  body,
}: {
  substancesHref: string;
  effectsHref: string;
  effectsLabel: string;
  reportsHref: string;
  reportsLabel: string;
  title?: string;
  body?: string;
}) {
  const t = useT();

  return (
    <div className="relative">
      <p className="type-meta-label theme-text-faint">
        404
      </p>

      <h1 className="font-display mt-4 text-4xl font-bold tracking-tight sm:text-5xl">
        {t(title ?? "Page not found")}
      </h1>

      <p className="theme-text-secondary mt-4 max-w-md text-base leading-7">
        {t(body ?? "That page doesn’t exist or may have moved.")}
      </p>

      <div className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-3">
        <Button asChild variant="accent" size="lg">
          <SmartLink href={substancesHref}>{t("Browse substances")}</SmartLink>
        </Button>
        <div className="flex items-center gap-x-3 text-sm">
          <SmartLink
            href={effectsHref}
            className={SECOND_LINK_CLASS}
          >
            {t(effectsLabel)}
          </SmartLink>
          <span aria-hidden="true" className="theme-text-faint">
            &middot;
          </span>
          <SmartLink
            href={reportsHref}
            className={SECOND_LINK_CLASS}
          >
            {t(reportsLabel)}
          </SmartLink>
        </div>
      </div>
    </div>
  );
}