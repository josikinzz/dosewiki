import { SmartLink } from "@/components/common/SmartLink";

import { AppImage } from "@/components/common/AppImage";
import {
  DefinitionList,
  DefinitionRow,
} from "@/components/common/DefinitionList";
import { Icon } from "@/components/common/Icon";
import { proseLinkClassName } from "@/components/common/ProseLink";
import {
  PublicNameChip,
  PublicOverline,
  PublicPill,
} from "@/components/common/PublicTokens";
import { MediaPlaceholder } from "@/components/layout/PublicFeedbackPrimitives";
import { PublicContentShell } from "@/components/layout/PublicPagePrimitives";
import { Button } from "@/components/ui/button";
import { ContentCard, NestedContentCard, Surface } from "@/components/ui/surface";
import { AudioReplicationPlayer } from "@/features/effects/components/AudioReplicationPlayer";
import { audioWaveformBars } from "@/features/replications/audioWaveform";
import { ViewerEntryLink } from "@/features/replications/components/ViewerEntryLink";
import {
  formatClipLength,
  formatMediaFormat,
  formatWorkDate,
} from "@/features/replications/workFacts";
import { decodeWorkTitle } from "@/features/effects/gallery/workTitle";
import { focusRingClassName } from "@/components/ui/surface";
import { cn } from "@/lib/utils";
import { getRequestLocale, t } from "@/i18n/server";
import {
  getExternalSourceUrl,
  getRightsSummary,
  siteName,
} from "@/features/effects/components/replicationCredit";
import { buildReplicationViewerUrl } from "@/features/replications/galleryUrlState";
import type { ReplicationWithUrl } from "@/types/replications";
import type { PublicReplicationIdentityAttribution } from "@server/data/publicData";
import { publicHref } from "@/utils/publicHref";
import { buildAttributionLine } from "./replicationAttribution";
import type { EffectCategoryLink } from "./replicationSubject";

export interface ReplicationDetailPageProps {
  replication: ReplicationWithUrl;
  effectName: string | null;
  effectSlug: string | null;
  artistProfileHref: string | null;
  identityAttribution?: PublicReplicationIdentityAttribution | null;
  effectCategories: EffectCategoryLink[];
}

const termClassName = "theme-text-faint type-meta-label sm:pt-1";
const bodyClassName = "theme-text-secondary text-sm leading-6";

function formatFileSize(bytes?: number) {
  if (!bytes || bytes <= 0) return null;
  const mb = bytes / 1_000_000;
  return mb >= 1 ? `${mb.toFixed(1)} MB` : `${Math.round(bytes / 1000)} kB`;
}

export function ReplicationDetailPage({
  replication,
  effectName,
  effectSlug,
  artistProfileHref,
  identityAttribution = null,
  effectCategories,
}: ReplicationDetailPageProps) {
  const collectionPath = effectSlug
    ? publicHref.effect(effectSlug)
    : publicHref.replications();
  const viewerHref = buildReplicationViewerUrl(
    collectionPath,
    replication.slug,
  );
  const isVideo = replication.type === "video";
  const isAudio = replication.type === "audio";
  const isGif = replication.format?.toLowerCase() === "gif";
  const previewSource = isAudio
    ? undefined
    : isGif
      ? replication.motion_poster_url
      : isVideo
        ? replication.thumbnail_url
        : replication.url ?? replication.thumbnail_url;
  const artistName =
    identityAttribution?.creator.display_name.trim() ||
    replication.artist?.trim() ||
    t("Unattributed");
  const sourceUrl = getExternalSourceUrl(replication);
  const attribution = buildAttributionLine(replication);
  const fileSize = formatFileSize(replication.file_size);
  const duration = formatClipLength(replication.duration);
  const workDate = formatWorkDate(replication.date_info, getRequestLocale(), t);
  const title = decodeWorkTitle(replication.title);
  const [correctionBefore, correctionAfter] = t(
    "To correct a credit or request removal, see the {{terms}}.",
  ).split("{{terms}}");

  return (
    <PublicContentShell focusTarget>
      <SmartLink
        href={publicHref.replications()}
        className={cn(
          "theme-back-link group inline-flex min-h-11 items-center gap-1 rounded-full text-sm font-medium transition-colors motion-reduce:transition-none",
          focusRingClassName,
        )}
      >
        <Icon
          icon="lucide:arrow-left"
          className="h-4 w-4 transition group-hover:-translate-x-0.5 motion-reduce:transition-none"
          aria-hidden
        />
        {t("Replications")}
      </SmartLink>

      <header className="mt-3 flex flex-col items-start gap-x-6 gap-y-4 sm:flex-row sm:justify-between">
        <div className="min-w-0">
          <h1
            className={cn(
              "type-item-title theme-accent-heading",
              // Some titles are whole posts. Keep the artist's words, set smaller.
              title.length > 80 &&
                "!text-pretty !leading-snug [--type-size-item-title:1.25rem] sm:[--type-size-item-title:1.5rem]",
            )}
          >
            {title}
          </h1>
          <p className="theme-text-muted mt-1.5 text-sm">
            {artistProfileHref ? (
              <SmartLink href={artistProfileHref} className={proseLinkClassName}>
                {artistName}
              </SmartLink>
            ) : (
              artistName
            )}
          </p>
        </div>
        {isAudio ? null : (
          <Button asChild className="shrink-0">
            <ViewerEntryLink href={viewerHref} slug={replication.slug}>
              <Icon
                icon={isVideo ? "lucide:play" : "lucide:maximize-2"}
                className="h-4 w-4"
                aria-hidden
              />
              {t("Open in viewer")}
            </ViewerEntryLink>
          </Button>
        )}
      </header>

      <figure className="mt-5">
        {isAudio && replication.url ? (
          <Surface
            variant="card"
            padding="lg"
            radius="xl"
            className="flex flex-col gap-4"
          >
            <span
              aria-hidden
              className="flex h-16 items-end justify-center gap-[3px]"
            >
              {audioWaveformBars(replication.slug || replication.title, 48).map(
                (height, index) => (
                  <span
                    key={index}
                    className="theme-replication-waveform-bar w-[3px] rounded-full"
                    style={{ height: `${height}%` }}
                  />
                ),
              )}
            </span>
            <AudioReplicationPlayer
              src={replication.url}
              label={title}
              knownDuration={replication.duration}
            />
          </Surface>
        ) : previewSource ? (
          <ViewerEntryLink
            href={viewerHref}
            slug={replication.slug}
            aria-hidden
            tabIndex={-1}
            className="theme-media-thumbnail-border group relative block overflow-hidden rounded-card border bg-black"
          >
            <AppImage
              src={previewSource}
              alt={title}
              width={replication.width ?? 1600}
              height={replication.height ?? 900}
              priority
              sizes="(max-width: 768px) 100vw, 960px"
              className="max-h-[70vh] w-full object-contain"
            />
            {isVideo || isGif ? (
              <span className="theme-media-tile-title absolute inset-0 grid place-items-center">
                <span className="grid size-14 place-items-center rounded-full bg-black/60 backdrop-blur-sm transition-opacity group-hover:opacity-85 motion-reduce:transition-none">
                  <Icon
                    icon="lucide:play"
                    size={24}
                    className="fill-current"
                    aria-hidden
                  />
                </span>
              </span>
            ) : null}
          </ViewerEntryLink>
        ) : (
          <MediaPlaceholder
            kind="empty"
            title={t("Preview unavailable")}
            description={t("Open the viewer to load the original media.")}
            className="aspect-video"
          />
        )}

        <figcaption className="theme-text-faint mt-3 flex flex-wrap items-center gap-x-3 gap-y-2 text-xs">
          <PublicPill
            icon={
              isVideo
                ? "lucide:video"
                : isAudio
                  ? "lucide:audio-lines"
                  : "lucide:image"
            }
            size="sm"
          >
            {isVideo ? t("Video") : isAudio ? t("Audio") : t("Image")}
          </PublicPill>
          {replication.width && replication.height ? (
            <span className="tabular-nums">
              {replication.width} × {replication.height}
            </span>
          ) : null}
          {replication.format ? (
            <span>{formatMediaFormat(replication.format)}</span>
          ) : null}
          {duration ? <span className="tabular-nums">{duration}</span> : null}
          {fileSize ? <span className="tabular-nums">{fileSize}</span> : null}
          {workDate ? <span className="tabular-nums">{workDate}</span> : null}
          <a
            href={replication.url}
            target="_blank"
            rel="noopener noreferrer"
            className={`${proseLinkClassName} sm:ml-auto`}
          >
            {isAudio
              ? t("Open audio file")
              : isVideo
                ? t("Open video file")
                : t("Open full size")}
          </a>
        </figcaption>
      </figure>

      {effectName && effectSlug ? (
        <section className="mt-6" aria-labelledby="replication-subject">
          <PublicOverline as="h2" id="replication-subject">
            {t("Replicates")}
          </PublicOverline>

          <p className="mt-2">
            <SmartLink
              href={publicHref.effect(effectSlug)}
              className="theme-accent-heading font-display text-xl font-semibold tracking-tight transition-colors hover:text-dose-accent-strong theme-focus-ring"
            >
              {effectName}
            </SmartLink>
          </p>

          {effectCategories.length > 0 ? (
            <ul
              aria-label={t("{{name}} categories", { name: effectName })}
              className="mt-3 flex flex-wrap gap-2"
            >
              {effectCategories.map((category) => (
                <li key={category.slug}>
                  <PublicNameChip
                    as={SmartLink}
                    href={publicHref.effectCategory(category.slug)}
                    icon={category.icon}
                    interactive
                  >
                    {category.name}
                  </PublicNameChip>
                </li>
              ))}
            </ul>
          ) : null}
        </section>
      ) : null}

      <ContentCard className="mt-6">
        <h2 className="theme-accent-heading font-display text-lg font-semibold tracking-tight">
          {t("Credit & licence")}
        </h2>

        <DefinitionList className="mt-5 divide-y divide-dose-border">
          {identityAttribution ? (
            <DefinitionRow
              semantic
              term={t("Posted by")}
              termClassName={termClassName}
              bodyClassName={bodyClassName}
            >
              {identityAttribution.poster.profile_url ? (
                <a
                  href={identityAttribution.poster.profile_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={proseLinkClassName}
                >
                  {identityAttribution.poster.display_name}
                </a>
              ) : (
                identityAttribution.poster.display_name
              )}
              {identityAttribution.poster.platform ? (
                <>
                  {" "}
                  {t("on {{platform}}", {
                    platform: identityAttribution.poster.platform,
                  })}
                </>
              ) : null}
            </DefinitionRow>
          ) : null}

          {identityAttribution?.proven_different_creator ? (
            <DefinitionRow
              semantic
              term={t("Creator")}
              termClassName={termClassName}
              bodyClassName={bodyClassName}
            >
              {artistProfileHref ? (
                <SmartLink href={artistProfileHref} className={proseLinkClassName}>
                  {identityAttribution.creator.display_name}
                </SmartLink>
              ) : (
                identityAttribution.creator.display_name
              )}
            </DefinitionRow>
          ) : null}

          {replication.rightsholder ? (
            <DefinitionRow
              semantic
              term={t("Rights holder")}
              termClassName={termClassName}
              bodyClassName={bodyClassName}
            >
              {replication.rightsholder}
            </DefinitionRow>
          ) : null}

          <DefinitionRow
            semantic
            term={t("Licence")}
            termClassName={termClassName}
            bodyClassName={bodyClassName}
          >
            {replication.license_name ? (
              replication.license_url ? (
                <a
                  href={replication.license_url}
                  target="_blank"
                  rel="license noopener noreferrer"
                  className={proseLinkClassName}
                >
                  {replication.license_name}
                </a>
              ) : (
                replication.license_name
              )
            ) : (
              getRightsSummary(replication, t)
            )}
            {replication.permission_notes ? (
              <span className="theme-text-faint block mt-1">
                {replication.permission_notes}
              </span>
            ) : null}
          </DefinitionRow>

          {sourceUrl ? (
            <DefinitionRow
              semantic
              term={t("Source")}
              termClassName={termClassName}
              bodyClassName="text-sm leading-6"
            >
              <a
                href={sourceUrl}
                target="_blank"
                rel="noopener noreferrer"
                className={proseLinkClassName}
              >
                {siteName(sourceUrl)}
              </a>
            </DefinitionRow>
          ) : null}
        </DefinitionList>

        {attribution ? (
          <NestedContentCard className="mt-4">
            <p className="theme-text-faint type-meta-label">
              {t("Attribution")}
            </p>
            <p className="theme-text-secondary mt-2 select-all text-sm leading-6">
              {attribution}
            </p>
          </NestedContentCard>
        ) : null}

        <p className="theme-text-faint mt-4 text-xs leading-5">
          {correctionBefore}
          <SmartLink
            href="/docs/license#replication-media-terms"
            className={proseLinkClassName}
          >
            {t("licensing terms")}
          </SmartLink>
          {correctionAfter}
        </p>
      </ContentCard>
    </PublicContentShell>
  );
}
