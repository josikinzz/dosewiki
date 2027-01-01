"use client";

import type { ReactNode } from "react";
import { SmartLink } from "@/components/common/SmartLink";
import { AppImage } from "@/components/common/AppImage";
import { Icon } from "@/components/common/Icon";
import { PublicPill } from "@/components/common/PublicTokens";
import { ContributorAvatar } from "@/components/layout/PublicPagePrimitives";
import { focusRingClassName } from "@/components/ui/surface";
import { useT } from "@/i18n/client";
import { cn } from "@/lib/utils";
import { linkLabel } from "@/features/effects/components/replicationCredit";
import { artistLinkPresentation, formatArtistWorksLine } from "./artistPageModel";
import { APPROVED_REPLICATOR_LABEL, REPLICATION_ARTIST_ROLE, VERIFIED_REPLICATOR_LABEL } from "../replicationVocabulary";

export interface ArtistIdentityHeaderProps {
  name: string;
  browseAllHref: string;
  attributed: boolean;
  avatarUrl?: string | null;
  verifiedReplicator?: boolean;
  approvedReplicator?: boolean;
  role?: string | null;
  bio?: ReactNode;
  links: readonly { label: string; url: string }[];
  counts: { count: number; imageCount: number; videoCount: number };
  /** Linked totals for non-art contributions listed below the showcase. */
  contributionCounts?: ReactNode;
}

export function ArtistIdentityHeader({
  name,
  browseAllHref,
  attributed,
  avatarUrl,
  verifiedReplicator = false,
  approvedReplicator = false,
  role,
  bio,
  links,
  counts,
  contributionCounts,
}: ArtistIdentityHeaderProps) {
  const t = useT();
  const storedRole = role?.trim() ?? "";
  const trimmedRole = storedRole === REPLICATION_ARTIST_ROLE ? t(REPLICATION_ARTIST_ROLE) : storedRole;

  return (
    <header
      aria-label={t("About {{name}}", { name })}
      data-testid="artist-identity"
      className="space-y-5"
    >
      <div>
        <SmartLink
          href={browseAllHref}
          className={cn(
            "theme-back-link group inline-flex min-h-11 items-center gap-1 rounded-full text-sm font-medium",
            "transition-colors motion-reduce:transition-none",
            focusRingClassName,
          )}
        >
          <Icon
            icon="lucide:arrow-left"
            className="h-4 w-4 transition group-hover:-translate-x-0.5 motion-reduce:transition-none"
          />
          {t("All artists")}
        </SmartLink>
      </div>

      <div className="flex flex-wrap items-center gap-x-5 gap-y-4 sm:gap-x-6">
        {attributed ? (
          <ContributorAvatar
            imageUrl={avatarUrl}
            name={name}
            size="md"
            lifted
          />
        ) : null}
        <div className="min-w-0 max-w-full">
          <h1 className="type-item-title theme-accent-heading">
            {name}
          </h1>
          <p className="theme-text-muted mt-1.5 break-words text-sm font-medium tabular-nums [overflow-wrap:anywhere]">
            {trimmedRole ? (
              <>
                <span data-testid="contributor-role">{trimmedRole}</span>
                <span aria-hidden="true" className="opacity-60">
                  {" · "}
                </span>
              </>
            ) : null}
            {formatArtistWorksLine(counts, t)}
          </p>
          {contributionCounts}
          {approvedReplicator || verifiedReplicator ? (
            <div className="mt-2 flex flex-wrap gap-2">
              {approvedReplicator ? (
                <PublicPill
                  tone="accent"
                  icon="lucide:star"
                  data-testid="approved-replicator-badge"
                >
                  {t(APPROVED_REPLICATOR_LABEL)}
                </PublicPill>
              ) : null}
              {verifiedReplicator ? (
                <PublicPill
                  tone="accent"
                  icon="lucide:badge-check"
                  data-testid="verified-replicator-badge"
                >
                  {t(VERIFIED_REPLICATOR_LABEL)}
                </PublicPill>
              ) : null}
            </div>
          ) : null}
        </div>
      </div>

      {links.length > 0 ? (
        <nav
          aria-label={t("{{name}} links", { name })}
          className="flex flex-wrap gap-2"
        >
          {links.map((link) => (
            <ArtistLinkPill key={link.url} label={link.label} url={link.url} />
          ))}
        </nav>
      ) : null}

      {bio ? (
        <div className="theme-text-secondary max-w-[72ch] text-sm">
          {bio}
        </div>
      ) : null}
    </header>
  );
}

/** An outside link, shown under the site's own name in its own case. */
export function ArtistLinkPill({ label, url }: { label: string; url: string }) {
  const { icon, faviconSrc } = artistLinkPresentation(url);

  return (
    <PublicPill
      as="a"
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      className={cn(
        "group min-h-9 max-w-full gap-2 px-3.5 transition-opacity [@media(pointer:coarse)]:min-h-11 hover:opacity-90 theme-focus-ring",
      )}
    >
      {faviconSrc ? (
        <AppImage
          src={faviconSrc}
          alt=""
          width={16}
          height={16}
          className="size-4 shrink-0 rounded-chip"
        />
      ) : (
        <Icon icon={icon ?? "lucide:globe"} size={14} className="shrink-0 text-current" />
      )}
      <span className="min-w-0 truncate text-sm font-medium normal-case tracking-normal">{linkLabel({ label, url })}</span>
      <Icon
        icon="lucide:arrow-up-right"
        size={14}
        className="theme-text-faint shrink-0 transition-opacity group-hover:opacity-80"
      />
    </PublicPill>
  );
}
