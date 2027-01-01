import { SmartLink } from "@/components/common/SmartLink";
import { getRequestLocale, t } from "@/i18n/server";
import { ArticleSection } from "@/components/common/ArticleSection";
import { proseLinkClassName } from "@/components/common/ProseLink";
import { PublicOverline } from "@/components/common/PublicTokens";
import { SkeletonPulse } from "@/components/layout/PublicFeedbackPrimitives";
import { AudioReplicationCard } from "@/features/effects/components/AudioReplicationCard";
import { audioReplicationFromRow } from "@/features/effects/audioReplicationIndex";
import { ReplicationShowcase } from "@/features/replications/components/ReplicationShowcase";
import { SHOWCASE_WORK_CAP } from "@/features/replications/components/showcaseWork";
import { buildReplicationViewerUrl } from "@/features/replications/galleryUrlState";
import { publicHref } from "@/utils/publicHref";
import { getPublicReplicationsByEffect } from "@server/data/publicData";
import { getEffectShowcaseWorks } from "@server/replications/showcaseCollections";

export async function EffectReplicationsSection({
  effectSlug,
  showAudio = true,
}: {
  effectSlug: string;
  /** Off when the article lists its own clips, with descriptions, in a later section. */
  showAudio?: boolean;
}) {
  const locale = getRequestLocale();
  const [collection, replications] = await Promise.all([
    getEffectShowcaseWorks(effectSlug, locale),
    getPublicReplicationsByEffect(effectSlug),
  ]);
  const works = collection?.works ?? [];
  const effectName = collection?.effectName;
  const audio = showAudio ? replications.filter((row) => row.type === "audio") : [];

  return (
    <ArticleSection
      id="replications"
      icon="lucide:image"
      heading={t("Replications")}
      spacing="effect"
    >
      <div className="mt-6">
        {works.length > 0 ? (
          <>
            <ReplicationShowcase
              works={works.slice(0, SHOWCASE_WORK_CAP)}
              totalCount={works.length}
              effectSlug={effectSlug}
              collectionLabel={t("{{name}} replications", {
                name: effectName ?? effectSlug.replace(/-/g, " "),
              })}
              showHeading={false}
              collectionSource={{ kind: "effect", slug: effectSlug }}
            />
            <p className="mt-4 text-sm">
              <SmartLink
                href={buildReplicationViewerUrl(
                  publicHref.effect(effectSlug),
                  works[0].slug,
                )}
                className={proseLinkClassName}
              >
                {t("Browse all replications ({{count}})", {
                  count: works.length.toLocaleString("en-US"),
                })}
              </SmartLink>
            </p>
          </>
        ) : null}

        {audio.length > 0 ? (
          <div className="mt-8">
            <PublicOverline as="h3">{t("Audio")}</PublicOverline>
            <div className="mt-3 grid grid-cols-1 gap-4 sm:grid-cols-2">
              {audio.map((row) => (
                <AudioReplicationCard
                  key={row.slug}
                  audio={audioReplicationFromRow(row)}
                />
              ))}
            </div>
          </div>
        ) : null}
      </div>
    </ArticleSection>
  );
}

export function EffectReplicationsSectionFallback() {
  return (
    <ArticleSection
      id="replications"
      icon="lucide:image"
      heading={t("Replications")}
      spacing="effect"
      aria-busy="true"
      aria-live="polite"
    >
      <div className="mt-6 aspect-video max-h-[380px] overflow-hidden rounded-card" aria-label={t("Loading replications")}>
        <SkeletonPulse height="h-full" className="rounded-none" />
      </div>
    </ArticleSection>
  );
}
