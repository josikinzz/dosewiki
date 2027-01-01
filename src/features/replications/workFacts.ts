import { formatPlaybackTime } from "@/features/effects/components/audioPlaybackTime";
import type { Translate, UiLocale } from "@/i18n/messages";
import { formatTripDateLabel } from "@/utils/tripReportDate";

const ISO_DATE = /\d{4}-\d{2}-\d{2}/g;

/** Length of a clip, or null when it is unknown or under a second. */
export function formatClipLength(seconds: number | null | undefined): string | null {
  return seconds && seconds >= 1 ? formatPlaybackTime(seconds) : null;
}

export function formatMediaFormat(format: string): string {
  const name = format.trim().toUpperCase();
  return name === "WEBP" ? "WebP" : name;
}

/**
 * When a work was made or first seen. Stored values include "2020-11-07",
 * "2013", "on or before 2022-03-26" and "2010-11-01/2010-11-30"; wording that
 * holds no full date is shown as it is.
 */
export function formatWorkDate(
  info: { value?: string | null; kind: string } | null | undefined,
  locale: UiLocale,
  t: Translate,
): string | null {
  const value = info?.value?.trim();
  if (!info || !value || info.kind === "unknown" || info.kind === "inferred") return null;
  const dates = (value.match(ISO_DATE) ?? []).map((date) => formatTripDateLabel(date, locale, t, "day") ?? date);
  if (dates.length === 2) return `${dates[0]} – ${dates[1]}`;
  const atLatest = info.kind === "upper_bound" || /^(?:on or before|≤)/i.test(value);
  const label = dates[0] ?? value.replace(/^(?:on or before|≤)\s*/i, "").replace(/^(\d{4})-(\d{4})$/, "$1–$2");
  return atLatest ? `≤ ${label}` : label;
}
