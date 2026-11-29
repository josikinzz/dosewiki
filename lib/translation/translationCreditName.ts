export const TRANSLATION_CREDIT_NAME_MIN = 2;
export const TRANSLATION_CREDIT_NAME_MAX = 60;

const ALLOWED = /^[\p{L}\p{M}\p{N}][\p{L}\p{M}\p{N} .'’\-_·・]*$/u;

export type CreditNameResult = { ok: true; displayName: string | null } | { ok: false; message: string };

export function parseTranslationCreditName(raw: unknown): CreditNameResult {
  if (raw === null || raw === undefined || raw === false) return { ok: true, displayName: null };
  if (typeof raw !== "string") return { ok: false, message: "Enter a display name, or turn credit off." };
  const name = raw.normalize("NFC").replace(/\s+/g, " ").trim();
  if (!name) return { ok: true, displayName: null };
  if (name.length < TRANSLATION_CREDIT_NAME_MIN || name.length > TRANSLATION_CREDIT_NAME_MAX) {
    return { ok: false, message: `Use ${TRANSLATION_CREDIT_NAME_MIN} to ${TRANSLATION_CREDIT_NAME_MAX} characters.` };
  }
  if (!ALLOWED.test(name) || /https?:|www\.|\.(?:com|net|org|io|cn|ru)\b/i.test(name)) {
    return { ok: false, message: "Use letters, digits, spaces and simple punctuation. No email addresses or links." };
  }
  return { ok: true, displayName: name };
}
