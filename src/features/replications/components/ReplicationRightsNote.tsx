"use client";

import { ReaderLink } from "@/components/common/SmartLink";
import { proseLinkClassName } from "@/components/common/ProseLink";
import { useT } from "@/i18n/client";
import { cn } from "@/lib/utils";

/** The one rights sentence shown under every group of replications. */
export function ReplicationRightsNote({ className }: { className?: string }) {
  const t = useT();
  const [before, after] = t(
    "Replications are credited to their creator when known. Rights remain with the creator or rightsholder unless an item states another licence. See the {{terms}} to correct a credit or request removal.",
  ).split("{{terms}}");
  return (
    <p className={cn("theme-text-muted text-xs leading-5", className)}>
      {before}
      <ReaderLink href="/docs/license#replication-media-terms" className={proseLinkClassName}>
        {t("licensing terms")}
      </ReaderLink>
      {after}
    </p>
  );
}
