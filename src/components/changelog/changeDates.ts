import { formattingLocale, type UiLocale } from "@/i18n/messages";

const formats = new Map<string, Intl.DateTimeFormat>();

function format(locale: UiLocale, key: string, options: Intl.DateTimeFormatOptions) {
  const id = `${locale}/${key}`;
  let found = formats.get(id);
  if (!found) {
    found = new Intl.DateTimeFormat(formattingLocale(locale), { ...options, timeZone: "UTC" });
    formats.set(id, found);
  }
  return found;
}

/** One UTC day for an edit wherever it is listed, such as "22 December 2026". */
export function formatChangeDay(createdAt: string, locale: UiLocale): string {
  return format(locale, "day", { day: "numeric", month: "long", year: "numeric" }).format(new Date(createdAt));
}

export function formatChangeTime(createdAt: string, locale: UiLocale, withSeconds = false): string {
  return format(locale, withSeconds ? "seconds" : "minutes", {
    hour: "2-digit",
    minute: "2-digit",
    ...(withSeconds ? { second: "2-digit" } : {}),
    hourCycle: "h23",
  }).format(new Date(createdAt));
}
