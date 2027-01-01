"use client";

import { SmartLink } from "@/components/common/SmartLink";
import { useEffect } from "react";
import { getStatusRecoveryLink } from "@server/next/statusRecoveryLinks";
import { Button } from "@/components/ui/button";
import { msg, useT } from "@/i18n/client";
import { reportClientError } from "@/lib/reportClientError";
import { StatusPageShell } from "./StatusPageShell";

export type RouteErrorRecovery = {
  href: string;
  label: string;
};

type RouteErrorPageProps = {
  error: Error & { digest?: string };
  reset: () => void;
  boundary: string;
  recovery?: RouteErrorRecovery;
};

export function RouteErrorPage({ error, reset, boundary, recovery }: RouteErrorPageProps) {
  const t = useT();
  const target = recovery ?? {
    href: getStatusRecoveryLink("substances").href,
    label: msg("Back to substances"),
  };

  useEffect(() => {
    reportClientError(error, { boundary });
  }, [boundary, error]);

  // Move focus to the error so screen readers announce it. Leave focus alone
  // while someone is typing in a field that is still on the page.
  useEffect(() => {
    const active = document.activeElement;
    if (active instanceof HTMLElement && active.isConnected && active.matches("input, textarea, select, [contenteditable]")) return;
    document.getElementById("main-content")?.focus({ preventScroll: true });
  }, [error]);

  return (
    <StatusPageShell
      statusIcon="lucide:triangle-alert"
      statusTone="danger"
      title={t("Something went wrong")}
      description={t("This page didn’t load. Try again, or go back to a page that works.")}
      actions={
        <>
          <Button type="button" onClick={reset} variant="accent">
            {t("Try again")}
          </Button>
          <Button asChild variant="outline">
            <SmartLink href={target.href}>{t(target.label)}</SmartLink>
          </Button>
        </>
      }
      minHeightClassName="min-h-[60vh]"
    />
  );
}
