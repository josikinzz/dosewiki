import { SmartLink } from "@/components/common/SmartLink";

import { SearchEmptyState } from "@/components/common/SearchEmptyState";
import { SectionCard } from "@/components/common/SectionCard";
import { getPublicAudioReplications, getPublicEffectAudioIndex } from "@server/data/publicData";
import { getLocalizedEffectNames } from "@server/translation/localizedRecords";
import type { LiveLocale } from "@server/next/localeHostPolicy";
import { buildPublicPageMetadata } from "@server/next/publicSite";
import { getCopyByKeys } from "@server/next/copyBlocks";
import { AudioReplicationCard } from "@/features/effects/components/AudioReplicationCard";
import { ReplicationRightsNote } from "@/features/replications/components/ReplicationRightsNote";
import { ReplicationsTabNav } from "@/features/replications/components/ReplicationsTabNav";
import {
  collectAudioReplications,
  countAudioReplicationArtists,
} from "@/features/effects/audioReplicationIndex";
import { msg, t } from "@/i18n/server";

export async function getReplicationAudioMetadata() {
  const copy = await getCopyByKeys(["seo-replications-audio-description"]);

  return buildPublicPageMetadata({
    title: msg("Audio Replications"),
    description: t(
      copy.text("seo-replications-audio-description") ||
        msg("Audio recreations of subjective effects, credited to the artists who made them and preserved from the Effect Index archive."),
    ),
    route: { family: "replicationAudio" },
  });
}

export async function ReplicationAudioRoute({ locale = null }: { locale?: LiveLocale | null }) {
  const [audioIndex, audioReplications] = await Promise.all([
    getPublicEffectAudioIndex(),
    getPublicAudioReplications(),
  ]);
  let effects = audioIndex;
  if (locale) {
    const names = await getLocalizedEffectNames(effects.map((effect) => effect.name), locale.code);
    effects = effects.map((effect) => ({
      ...effect,
      name: names.get(effect.name) ?? effect.name,
    }));
  }
  const entries = collectAudioReplications(
    effects,
    audioReplications,
  );
  const artistCount = countAudioReplicationArtists(entries);

  return (
    <>
      <ReplicationsTabNav />
      <div className="mx-auto mt-8 w-full max-w-5xl">
        <h2 className="sr-only">{t("Audio")}</h2>

        {entries.length === 0 ? (
          <SectionCard>
            <SearchEmptyState
              icon="lucide:volume-off"
              title={t("No audio replications yet")}
              description={t("Audio replications have not been published yet. Check back soon.")}
            />
          </SectionCard>
        ) : (
          <>
            <p className="theme-text-secondary max-w-3xl text-lead leading-7">
              {t("Audio recreations of what a subjective effect sounds like, made by the artists credited on each clip.")}
            </p>

            <p className="theme-text-faint mt-2 text-xs tabular-nums">
              {entries.length === 1 ? t("{{count}} clip", { count: entries.length }) : t("{{count}} clips", { count: entries.length })}
              {artistCount > 0
                ? ` · ${artistCount === 1 ? t("{{count}} artist", { count: artistCount }) : t("{{count}} artists", { count: artistCount })}`
                : ""}
            </p>

            <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {entries.map((entry) => (
                <AudioReplicationCard
                  key={`${entry.effectSlug}-${entry.audio.title}`}
                  audio={entry.audio}
                  contextLabel={
                    <SmartLink
                      href={`/effects/${entry.effectSlug}`}
                      className="theme-accent-heading theme-focus-ring text-xs font-medium transition hover:opacity-90"
                    >
                      {entry.effectName}
                    </SmartLink>
                  }
                />
              ))}
            </div>

            <ReplicationRightsNote className="mt-8" />
          </>
        )}
      </div>
    </>
  );
}
