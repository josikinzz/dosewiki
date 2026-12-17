"use client";

import { Icon } from "@/components/common/Icon";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { TOUCH_HALO_Y } from "@/components/ui/touchTargets";
import { useT } from "@/i18n/client";
import { cn } from "@/lib/utils";
import { journalAppsById, type JournalAppId } from "./journalApps";

export function JournalLogMenu({
  slug,
  appIds,
  routeKey,
  routeLabel,
  className,
}: {
  slug: string;
  appIds: readonly JournalAppId[];
  routeKey: string;
  routeLabel: string;
  className?: string;
}) {
  const t = useT();
  const apps = journalAppsById(appIds);
  if (apps.length === 0) return null;

  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger
        aria-label={t("Log a dose: {{route}}", { route: t(routeLabel) })}
        className={cn(
          "group theme-focus-ring theme-text-secondary inline-flex min-h-7 shrink-0 cursor-pointer items-center gap-1 rounded-control py-0.5 ps-1 text-xs font-medium transition-colors hover:text-dose-accent-strong data-[state=open]:text-dose-accent-strong",
          TOUCH_HALO_Y,
          className,
        )}
      >
        <Icon icon="lucide:notebook-pen" size={16} />
        <span>{t("Log")}</span>
        <Icon
          icon="lucide:chevron-down"
          size={14}
          className="transition-transform duration-[var(--motion-base)] group-data-[state=open]:rotate-180 motion-reduce:transition-none"
        />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-48">
        <DropdownMenuLabel className="theme-text-muted text-xs font-normal">
          {t("Log in a journal app")}
        </DropdownMenuLabel>
        {apps.map((app) => (
          <DropdownMenuItem key={app.id} asChild>
            <a
              href={app.buildLogHref(slug, routeKey)}
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-9"
            >
              <Icon icon={app.icon} size={16} className="shrink-0" />
              <span className="font-medium">{app.name}</span>
              <span className="theme-text-muted ml-auto text-xs">
                {app.host}
              </span>
              <Icon icon="lucide:external-link" size={14} />
            </a>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
