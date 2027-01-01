"use client";

import { ArticleSubsectionCard } from "@/components/common/ArticleSection";
import { useT } from "@/i18n/client";
import { proseLinkClassName } from "@/components/common/ProseLink";
import type { AudioReplicationMetadata } from "@/types/replications";
import { AudioReplicationPlayer } from "./AudioReplicationPlayer";
import { getCreatorByline, getRightsSummary, hasKnownCreator, siteName } from "./replicationCredit";

interface AudioReplicationCardProps {
  audio: AudioReplicationMetadata;
  contextLabel?: React.ReactNode;
}

export function AudioReplicationCard({ audio, contextLabel }: AudioReplicationCardProps) {
  const t = useT();
  const [bylineBefore, bylineAfter] = t("by {{artist}}").split("{{artist}}");
  const rightsNote =
    audio.license_name || (audio.rights_status && audio.rights_status !== "creator-retained")
      ? getRightsSummary(audio, t)
      : null;
  const source = siteName(audio.source_url);
  return (
    <ArticleSubsectionCard padding="sm" variant="interactive">
      <div className="mb-3 flex flex-col gap-1">
        <span className="theme-text-primary text-sm font-semibold">{audio.title}</span>
        <span className="theme-text-muted text-xs">
          {audio.artist_url && hasKnownCreator(audio.artist) ? (
            <>
              {bylineBefore}
              <a href={audio.artist_url} target="_blank" rel="noopener noreferrer" className={proseLinkClassName}>
                {audio.artist}
              </a>
              {bylineAfter}
            </>
          ) : getCreatorByline(audio, t)}
        </span>
        {contextLabel}
      </div>
      <AudioReplicationPlayer src={audio.resource} label={audio.title} knownDuration={audio.duration} />
      {audio.description ? (
        <p className="theme-text-secondary mt-3 text-xs leading-5">{audio.description}</p>
      ) : null}
      {rightsNote || source ? (
        <p className="theme-text-faint mt-3 text-xs leading-5">
          {rightsNote && audio.license_url ? (
            <a href={audio.license_url} target="_blank" rel="license noopener noreferrer" className={proseLinkClassName}>
              {rightsNote}
            </a>
          ) : rightsNote}
          {source ? (
            <>
              {rightsNote ? " " : null}
              {t("Source")}:{" "}
              <a href={audio.source_url} target="_blank" rel="noopener noreferrer" className={proseLinkClassName}>
                {source}
              </a>
            </>
          ) : null}
        </p>
      ) : null}
    </ArticleSubsectionCard>
  );
}
