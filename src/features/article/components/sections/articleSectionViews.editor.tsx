"use client";

import { useT } from "@/i18n/client";
import {
  ReviewStatusBannerViewMarkup,
  type ReviewStatusBannerViewProps,
} from "./ReviewStatusBannerView";
import {
  HarmPotentialSectionViewMarkup,
  type HarmPotentialSectionViewProps,
} from "./HarmPotentialSectionView";
import {
  ArticleGapNoticeViewMarkup,
  type ArticleGapNoticeViewProps,
  ArticleSubsectionGapNoticeViewMarkup,
  type ArticleSubsectionGapNoticeViewProps,
  ArticleStubBannerViewMarkup,
  type ArticleStubBannerViewProps,
} from "./ArticleGapNoticeView";
import {
  ContributorsSectionViewMarkup,
  type ContributorsSectionViewProps,
} from "./ContributorsSectionView";
import {
  PsychosisRiskSubsectionViewMarkup,
  type RiskSubsectionItem,
  SeizureRiskSubsectionViewMarkup,
} from "./harm-potential/RisksSubsectionView";
import {
  AddictionSubsectionViewMarkup,
  type AddictionSubsectionViewProps,
} from "./harm-potential/AddictionSubsectionView";
import {
  SubstanceWarningBannersMarkup,
  type SubstanceWarningBannersProps,
} from "./SubstanceWarningBannersView";
import {
  LegalityMapViewMarkup,
  type LegalityMapViewProps,
  LegalitySectionViewMarkup,
  type LegalitySectionViewProps,
  ToneGroupHeadingMarkup,
  type ToneGroupHeadingProps,
} from "./LegalitySectionView";

export function ReviewStatusBannerView(props: ReviewStatusBannerViewProps) {
  const t = useT();
  return <ReviewStatusBannerViewMarkup {...props} t={t} />;
}

export function HarmPotentialSectionView(props: HarmPotentialSectionViewProps) {
  const t = useT();
  return <HarmPotentialSectionViewMarkup {...props} t={t} />;
}

export function ArticleGapNoticeView(props: ArticleGapNoticeViewProps) {
  const t = useT();
  return <ArticleGapNoticeViewMarkup {...props} t={t} />;
}

export function ArticleSubsectionGapNoticeView(props: ArticleSubsectionGapNoticeViewProps) {
  const t = useT();
  return <ArticleSubsectionGapNoticeViewMarkup {...props} t={t} />;
}

export function ArticleStubBannerView(props: ArticleStubBannerViewProps) {
  const t = useT();
  return <ArticleStubBannerViewMarkup {...props} t={t} />;
}

export function ContributorsSectionView(props: ContributorsSectionViewProps) {
  const t = useT();
  return <ContributorsSectionViewMarkup {...props} t={t} />;
}

export function PsychosisRiskSubsectionView(props: { risk: RiskSubsectionItem }) {
  const t = useT();
  return <PsychosisRiskSubsectionViewMarkup {...props} t={t} />;
}

export function SeizureRiskSubsectionView(props: { risk: RiskSubsectionItem }) {
  const t = useT();
  return <SeizureRiskSubsectionViewMarkup {...props} t={t} />;
}

export function AddictionSubsectionView(props: AddictionSubsectionViewProps) {
  const t = useT();
  return <AddictionSubsectionViewMarkup {...props} t={t} />;
}

export function SubstanceWarningBanners(props: SubstanceWarningBannersProps) {
  const t = useT();
  return <SubstanceWarningBannersMarkup {...props} t={t} />;
}

export function LegalityMapView(props: LegalityMapViewProps) {
  const t = useT();
  return <LegalityMapViewMarkup {...props} t={t} />;
}

export function LegalitySectionView(props: LegalitySectionViewProps) {
  const t = useT();
  return <LegalitySectionViewMarkup {...props} t={t} />;
}

export function ToneGroupHeading(props: ToneGroupHeadingProps) {
  const t = useT();
  return <ToneGroupHeadingMarkup {...props} t={t} />;
}

const articleSectionViews = {
  ReviewStatusBannerView,
  HarmPotentialSectionView,
  ArticleGapNoticeView,
  ArticleSubsectionGapNoticeView,
  ArticleStubBannerView,
  ContributorsSectionView,
  PsychosisRiskSubsectionView,
  SeizureRiskSubsectionView,
  AddictionSubsectionView,
  SubstanceWarningBanners,
  LegalityMapView,
  LegalitySectionView,
  ToneGroupHeading,
};

export default articleSectionViews;
