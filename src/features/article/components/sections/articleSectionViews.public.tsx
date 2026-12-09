import { t } from "@/i18n/server";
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
  return <ReviewStatusBannerViewMarkup {...props} t={t} />;
}

export function HarmPotentialSectionView(props: HarmPotentialSectionViewProps) {
  return <HarmPotentialSectionViewMarkup {...props} t={t} />;
}

export function ArticleGapNoticeView(props: ArticleGapNoticeViewProps) {
  return <ArticleGapNoticeViewMarkup {...props} t={t} />;
}

export function ArticleSubsectionGapNoticeView(props: ArticleSubsectionGapNoticeViewProps) {
  return <ArticleSubsectionGapNoticeViewMarkup {...props} t={t} />;
}

export function ArticleStubBannerView(props: ArticleStubBannerViewProps) {
  return <ArticleStubBannerViewMarkup {...props} t={t} />;
}

export function ContributorsSectionView(props: ContributorsSectionViewProps) {
  return <ContributorsSectionViewMarkup {...props} t={t} />;
}

export function PsychosisRiskSubsectionView(props: { risk: RiskSubsectionItem }) {
  return <PsychosisRiskSubsectionViewMarkup {...props} t={t} />;
}

export function SeizureRiskSubsectionView(props: { risk: RiskSubsectionItem }) {
  return <SeizureRiskSubsectionViewMarkup {...props} t={t} />;
}

export function AddictionSubsectionView(props: AddictionSubsectionViewProps) {
  return <AddictionSubsectionViewMarkup {...props} t={t} />;
}

export function SubstanceWarningBanners(props: SubstanceWarningBannersProps) {
  return <SubstanceWarningBannersMarkup {...props} t={t} />;
}

export function LegalityMapView(props: LegalityMapViewProps) {
  return <LegalityMapViewMarkup {...props} t={t} />;
}

export function LegalitySectionView(props: LegalitySectionViewProps) {
  return <LegalitySectionViewMarkup {...props} t={t} />;
}

export function ToneGroupHeading(props: ToneGroupHeadingProps) {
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
