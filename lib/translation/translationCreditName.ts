export const TRANSLATION_CREDIT_NAME_MIN = 2;
export const TRANSLATION_CREDIT_NAME_MAX = 60;

const ALLOWED = /^[\p{L}\p{M}\p{N}][\p{L}\p{M}\p{N} .'’\-_·・]*$/u;
const SEPARATORS = /[\s.'’\-_·・]+/gu;
const DOMAIN_LIKE = /(?:https?|www|:\/\/|@)|[\p{L}\p{N}][.。．][\p{L}\p{N}]{2,}/iu;

const CONFUSABLE: Record<string, string> = {
  а: "a", в: "b", е: "e", ё: "e", к: "k", м: "m", н: "h", о: "o", р: "p", с: "c", т: "t", у: "y", х: "x", ѕ: "s", і: "l", ї: "l", ј: "j", ԁ: "d", һ: "h", ӏ: "l", ԛ: "q", ԝ: "w",
  α: "a", β: "b", ε: "e", η: "n", ι: "l", κ: "k", μ: "u", ν: "v", ο: "o", ρ: "p", τ: "t", υ: "u", χ: "x", ω: "w",
  "0": "o", "1": "l", i: "l", "|": "l", "!": "l", "3": "e", "5": "s", "$": "s", "@": "a",
};

const RESERVED_WORDS = [
  "dose", "wiki", "admin", "administrator", "staff", "team", "moderator", "mod", "official", "translator", "editor", "support", "system",
  "管理员", "管理員", "管理", "官方", "编辑", "編輯", "译者", "譯者", "翻译", "翻譯", "团队", "團隊", "工作人员", "工作人員", "版主", "站长", "站長", "审校", "審校",
  "админ", "администратор", "администрация", "модератор", "редактор", "переводчик", "команда", "официальный", "официальная", "персонал", "сотрудник",
];
const RESERVED_INSIDE = ["dosewiki", "administrator", "moderator", "official"];

function fold(value: string): string {
  return [...value.normalize("NFKD").replace(/\p{M}+/gu, "").normalize("NFKC").toLowerCase()]
    .map((char) => CONFUSABLE[char] ?? char)
    .join("")
    .replace(/rn/g, "m")
    .replace(/vv/g, "w");
}

function tokens(value: string): string[] {
  return fold(value).split(SEPARATORS).filter(Boolean);
}

export function creditNameKey(name: string): string {
  return tokens(name).join("");
}

const RESERVED_TOKENS = new Set(RESERVED_WORDS.map(creditNameKey));
const RESERVED_SUBSTRINGS = [...RESERVED_INSIDE, ...RESERVED_WORDS.filter((word) => !/^[a-z]+$/.test(word))].map(creditNameKey);

export function isReservedCreditName(name: string): boolean {
  const key = creditNameKey(name);
  return tokens(name).some((token) => RESERVED_TOKENS.has(token)) || RESERVED_SUBSTRINGS.some((reserved) => key.includes(reserved));
}

export type CreditNameResult = { ok: true; displayName: string | null } | { ok: false; message: string };

const RESERVED_MESSAGE = "Choose a name that does not suggest dose.wiki staff or another contributor.";

export function parseTranslationCreditName(raw: unknown): CreditNameResult {
  if (raw === null || raw === undefined || raw === false) return { ok: true, displayName: null };
  if (typeof raw !== "string") return { ok: false, message: "Enter a display name, or turn credit off." };
  const name = raw.normalize("NFKC").replace(/\s+/g, " ").trim();
  if (!name) return { ok: true, displayName: null };
  if (name.length < TRANSLATION_CREDIT_NAME_MIN || name.length > TRANSLATION_CREDIT_NAME_MAX) {
    return { ok: false, message: `Use ${TRANSLATION_CREDIT_NAME_MIN} to ${TRANSLATION_CREDIT_NAME_MAX} characters.` };
  }
  if (!ALLOWED.test(name) || DOMAIN_LIKE.test(name)) {
    return { ok: false, message: "Use letters, digits, spaces and simple punctuation. No email addresses, links or domain names." };
  }
  if (creditNameKey(name).length < TRANSLATION_CREDIT_NAME_MIN) return { ok: false, message: `Use at least ${TRANSLATION_CREDIT_NAME_MIN} letters or digits.` };
  if (isReservedCreditName(name)) return { ok: false, message: RESERVED_MESSAGE };
  return { ok: true, displayName: name };
}

export const CREDIT_NAME_TAKEN_MESSAGE = "That name is already used, or looks too much like a name already used. Choose another.";
export const CREDIT_NAME_CURATED_MESSAGE = RESERVED_MESSAGE;
