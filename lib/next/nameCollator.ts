import { formattingLocale, type UiLocale } from "../../src/i18n/messages";

/** Orders names A to Z in the reader's language, ignoring case and counting numbers as numbers. */
export function nameCollator(locale: UiLocale): Intl.Collator {
  return new Intl.Collator(formattingLocale(locale), { sensitivity: "base", numeric: true });
}
