"use client";

import { SmartLink } from "@/components/common/SmartLink";
import { Icon } from "@/components/common/Icon";
import { proseLinkUnderlineClassName } from "@/components/common/ProseLink";
import { SITE_FLAVOR_CONFIG } from "@/config/siteFlavor";
import { cn } from "@/lib/utils";
import { useT } from "@/i18n/client";

export function BetaDisclaimer({ className }: { className?: string }) {
  const t = useT();

  const icon = (side: "start-0" | "end-0") => (
    <Icon
      icon="lucide:construction"
      size="1.25rem"
      className={cn("theme-beta-disclaimer-icon absolute top-1/2 -translate-y-1/2", side)}
    />
  );

  return (
    <span
      className={cn(
        "theme-beta-disclaimer-shell relative mx-auto block w-fit px-8 text-center",
        "max-md:max-w-[24rem] [text-wrap:pretty]",
        className,
      )}
    >
      {icon("start-0")}
      <span className="theme-beta-disclaimer-text">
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
      {icon("end-0")}
    </span>
  );
}
