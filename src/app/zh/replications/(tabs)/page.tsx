import {
  getReplicationsGalleryMetadata,
  ReplicationsGalleryRoute,
} from "@/app/replications/(tabs)/_components/ReplicationsGalleryRoute";
import { setRequestLocale } from "@/i18n/server";
import { LIVE_LOCALES } from "@server/next/localeHostPolicy";

export const revalidate = 21600;

const LOCALE = LIVE_LOCALES["zh.dose.wiki"];

export function generateMetadata() {
  setRequestLocale(LOCALE.code);
  return getReplicationsGalleryMetadata(null);
}

export default function LocalizedReplicationsPage() {
  setRequestLocale(LOCALE.code);
  return <ReplicationsGalleryRoute viewerSlug={null} locale={LOCALE} />;
}
