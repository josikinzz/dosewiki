"use client";

import { SmartLink } from "@/components/common/SmartLink";
import { Icon } from "@/components/common/Icon";
import { proseLinkUnderlineClassName } from "@/components/common/ProseLink";
import { SITE_FLAVOR_CONFIG } from "@/config/siteFlavor";
import { cn } from "@/lib/utils";
import { useT } from "@/i18n/client";

export function BetaDisclaimer({ className }: { className?: string }) {
  const t = useT();

  return (
    <span
      className={cn(
        "theme-beta-disclaimer-shell mx-auto block w-fit",
        "max-md:max-w-[24rem] [text-wrap:pretty]",
        className,
      )}
    >
      <Icon
        icon="lucide:construction"
        size="1.125rem"
        className="theme-beta-disclaimer-icon me-1.5 inline-block align-[-0.22em]"
      />
      <span className="theme-text-muted">
        {t(SITE_FLAVOR_CONFIG.flavor === "effectindex"
          ? "Substance entries are still in beta. They may contain inaccuracies and/or lack citations. See"
          : "dose.wiki is still in beta. Entries may contain inaccuracies and/or lack citations. See")}{" "}
        <SmartLink
          href="/docs/how"
          className={cn("theme-beta-disclaimer whitespace-nowrap", proseLinkUnderlineClassName)}
        >
          {t("our docs")}
        </SmartLink>{" "}
        {t("for more info.")}
      </span>
    </span>
  );
}
