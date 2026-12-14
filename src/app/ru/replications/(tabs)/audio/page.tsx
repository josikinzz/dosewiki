import {
  getReplicationAudioMetadata,
  ReplicationAudioRoute,
} from "@/app/replications/(tabs)/_components/ReplicationAudioRoute";
import { setRequestLocale } from "@/i18n/server";
import { LIVE_LOCALES } from "@server/next/localeHostPolicy";

export const revalidate = 21600;

const LOCALE = LIVE_LOCALES["ru.dose.wiki"];

export function generateMetadata() {
  setRequestLocale(LOCALE.code);
  return getReplicationAudioMetadata();
}

export default function LocalizedReplicationAudioPage() {
  setRequestLocale(LOCALE.code);
  return <ReplicationAudioRoute locale={LOCALE} />;
}
