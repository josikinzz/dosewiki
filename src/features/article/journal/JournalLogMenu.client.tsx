"use client";

import { AppImage } from "@/components/common/AppImage";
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
          "group theme-control-pill theme-focus-ring inline-flex min-h-7 shrink-0 items-center gap-1 rounded-full px-2 py-0.5",
          TOUCH_HALO_Y,
          className,
        )}
      >
        <Icon icon="lucide:notebook-pen" size={16} />
        <span aria-hidden="true" className="inline-flex items-center">
          <Icon icon="lucide:ellipsis" size={14} />
          <Icon
            icon="lucide:chevron-down"
            size={14}
            className="transition-transform duration-[var(--motion-base)] group-data-[state=open]:rotate-180 motion-reduce:transition-none"
          />
        </span>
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
              <AppImage
                src={app.iconSrc}
                alt=""
                width={16}
                height={16}
                className="size-4 shrink-0 rounded-[3px]"
              />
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
