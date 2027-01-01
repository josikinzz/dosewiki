import { SmartLink } from "@/components/common/SmartLink";
import { t } from "@/i18n/server";
import { AppImage } from "@/components/common/AppImage";
import { PageHeader } from "@/components/layout/PageHeader";
import { SEIRoadmapNotice } from "@/components/common/SEIRoadmapNotice";
import type { PublicRouteEmptyState } from "@server/next/publicRouteOutcomes";
import { icons } from "@/utils/iconNames";
import { EffectsIndexExplorer } from "./EffectsIndexExplorer";
import { buildEffectIndexMembership } from "./effectsIndexMembership";
import type { SEIIntroCopy } from "../components/seiIntroCopy";
import { selectIndexEffects, type TabId } from "./effectsIndexConfig";
import {
  EFFECT_INDEX_DEFAULT_VIEW,
  type EffectIndexView,
} from "@/utils/indexViewRoutes";

interface EffectSummary {
  slug: string;
  name: string;
  tags: string[];
}

interface EffectsIndexPageProps {
  effects: EffectSummary[];
  effectHrefPrefix?: string;
  emptyState?: PublicRouteEmptyState;
  introCopy?: SEIIntroCopy;
  tabBlobs?: Partial<Record<TabId, string>>;
  initialView?: EffectIndexView;
}

export function EffectsIndexPage({
  effects,
  effectHrefPrefix,
  emptyState,
  introCopy,
  tabBlobs,
  initialView = EFFECT_INDEX_DEFAULT_VIEW,
}: EffectsIndexPageProps) {
  const seiTitle = t("Subjective Effect Index");
  const { effects: eligibleEffects } = selectIndexEffects(effects);
  return (
    <main id="main-content" tabIndex={-1} className="mx-auto w-full px-4 pb-20 pt-12 2xl:px-8">
      <div className="mx-auto max-w-3xl md:max-w-4xl">
        <PageHeader
          title={seiTitle === "Subjective Effect Index" ? "Subjective Effect\u00A0Index" : seiTitle}
          icon={icons.subjectiveEffectIndex}
        />

        <div className="-mt-14 mb-12 flex flex-col items-center gap-2 relative z-10">
          <SmartLink
            href="/contributors/josie"
            className="group inline-flex items-center gap-2 py-1 transition-colors"
          >
            <AppImage
              src="/profile-avatars/josie/avatar.webp"
              alt="Josie Kins"
              width={22}
              height={22}
              className="h-[22px] w-[22px] rounded-full object-cover opacity-90 transition group-hover:opacity-100"
            />
            <span className="theme-text-faint text-xs first-letter:uppercase transition group-hover:text-dose-text-secondary">
              {t("created by")}{" "}
              <span className="theme-text-secondary font-semibold underline decoration-dose-divider decoration-1 underline-offset-[3px] transition group-hover:text-dose-accent group-hover:decoration-dose-accent">
                Josie Kins
              </span>
              {t(", 2011")}
            </span>
          </SmartLink>
          <SEIRoadmapNotice shimmer className="text-center" />
        </div>
      </div>

      <EffectsIndexExplorer
        key={initialView}
        initialView={initialView}
        effects={eligibleEffects.map(({ slug, name }) => ({ slug, name }))}
        membership={buildEffectIndexMembership(eligibleEffects)}
        effectHrefPrefix={effectHrefPrefix}
        emptyState={emptyState}
        introCopy={introCopy}
        tabBlobs={tabBlobs}
      />
    </main>
  );
}
