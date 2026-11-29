import { safeAuthReturnPath } from "./returnPath";
import translationLocaleNames from "../../i18n/translationLocaleNames.json";
const TRANSLATION_LOCALE_CODES = Object.keys(translationLocaleNames);

const APP_ROLES = ["admin", "editor_translator", "editor", "translator", "contributor", "proofreader", "viewer"] as const;

export type AppRole = (typeof APP_ROLES)[number];

const ROLE_FLOORS = ["admin", "editor", "translator", "contributor", "proofreader"] as const;

export type RoleFloor = (typeof ROLE_FLOORS)[number];

export function isRoleFloor(value: unknown): value is RoleFloor {
  return typeof value === "string" && ROLE_FLOORS.includes(value as RoleFloor);
}

const ROLE_CAPABILITIES: Record<AppRole, readonly RoleFloor[]> = {
  admin: ["admin", "editor", "translator", "contributor", "proofreader"],
  editor_translator: ["editor", "translator", "contributor", "proofreader"],
  editor: ["editor", "contributor", "proofreader"],
  translator: ["translator", "contributor", "proofreader"],
  contributor: ["contributor", "proofreader"],
  proofreader: ["proofreader"],
  viewer: [],
};

export const MANAGED_ROLES = ["editor", "translator", "editor_translator", "contributor", "proofreader"] as const;

export type ManagedRole = (typeof MANAGED_ROLES)[number];

export function isManagedRole(value: unknown): value is ManagedRole {
  return typeof value === "string" && MANAGED_ROLES.includes(value as ManagedRole);
}

export function roleMeetsFloor(role: AppRole | null | undefined, floor: RoleFloor): boolean {
  return role != null && ROLE_CAPABILITIES[role]?.includes(floor) === true;
}

export function managedRoleFor(editor: boolean, translator: boolean, contributor = true): ManagedRole {
  return editor ? (translator ? "editor_translator" : "editor") : translator ? "translator" : contributor ? "contributor" : "proofreader";
}

export function approvedGlossaryLocales(input: { role?: unknown; glossaryLocales?: unknown }): string[] {
  const role = resolveSessionRole(input);
  if (role === "admin") return [...TRANSLATION_LOCALE_CODES];
  const locales = input.glossaryLocales;
  if (!roleMeetsFloor(role, "translator") || !Array.isArray(locales)) return [];
  return TRANSLATION_LOCALE_CODES.filter((locale) => locales.includes(locale));
}

export function canAccessGlossaryLocale(input: { role?: unknown; glossaryLocales?: unknown }, locale: string): boolean {
  if (!TRANSLATION_LOCALE_CODES.includes(locale)) return false;
  const role = resolveSessionRole(input);
  return role === "admin" || (roleMeetsFloor(role, "translator") && Array.isArray(input.glossaryLocales) && input.glossaryLocales.includes(locale));
}

export function parseGlossaryLocaleGrant(role: ManagedRole, raw: unknown): string[] {
  const locales = raw === undefined ? [] : raw;
  if (!Array.isArray(locales) || locales.some((locale) => typeof locale !== "string" || !TRANSLATION_LOCALE_CODES.includes(locale))) {
    throw new Error("Choose known translation glossary languages.");
  }
  if (!roleMeetsFloor(role, "translator")) {
    if (locales.length) throw new Error("Glossary languages require the Translator role.");
    return [];
  }
  if (!locales.length) throw new Error("Choose at least one approved glossary language for a Translator.");
  return TRANSLATION_LOCALE_CODES.filter((locale) => locales.includes(locale));
}

type LocaleGrantInput = { role?: unknown; glossaryLocales?: unknown; proofreadLocales?: unknown };

export function approvedProofreadLocales(input: LocaleGrantInput): string[] {
  const role = resolveSessionRole(input);
  const locales = input.proofreadLocales;
  if (role === "admin" || !roleMeetsFloor(role, "proofreader") || !Array.isArray(locales)) return [];
  const translating = approvedGlossaryLocales(input);
  return TRANSLATION_LOCALE_CODES.filter((locale) => locales.includes(locale) && !translating.includes(locale));
}

export function canProofreadLocale(input: LocaleGrantInput, locale: string): boolean {
  return approvedProofreadLocales(input).includes(locale);
}

export function canOpenProofreadingLocale(input: LocaleGrantInput, locale: string): boolean {
  return canProofreadLocale(input, locale) || canAccessGlossaryLocale(input, locale);
}

export function proofreadingLocales(input: LocaleGrantInput): string[] {
  const open = new Set([...approvedProofreadLocales(input), ...approvedGlossaryLocales(input)]);
  return TRANSLATION_LOCALE_CODES.filter((locale) => open.has(locale));
}

export function parseProofreadLocaleGrant(role: ManagedRole, raw: unknown, glossaryLocales: readonly string[] = []): string[] {
  const locales = raw === undefined || raw === null ? [] : raw;
  if (!Array.isArray(locales) || locales.some((locale) => typeof locale !== "string" || !TRANSLATION_LOCALE_CODES.includes(locale))) {
    throw new Error("Choose known proofreading languages.");
  }
  if (!roleMeetsFloor(role, "proofreader")) return [];
  const translating = roleMeetsFloor(role, "translator") ? glossaryLocales : [];
  const granted = TRANSLATION_LOCALE_CODES.filter((locale) => locales.includes(locale) && !translating.includes(locale));
  if (role === "proofreader" && !granted.length) throw new Error("Choose at least one proofreading language for a Proofreader.");
  return granted;
}

export function proofreadLocalesAfterRoleChange(
  role: ManagedRole,
  requested: unknown,
  previous: readonly string[] | null | undefined,
  glossaryLocales: readonly string[] = [],
): string[] {
  if (requested !== undefined) return parseProofreadLocaleGrant(role, requested, glossaryLocales);
  if (!roleMeetsFloor(role, "proofreader")) return [];
  const kept = (previous ?? []).filter((locale) => TRANSLATION_LOCALE_CODES.includes(locale));
  return parseProofreadLocaleGrant(role, kept, glossaryLocales);
}

export function canApprove(role: AppRole | null | undefined): boolean {
  return roleMeetsFloor(role, "admin");
}

export function canDraft(role: AppRole | null | undefined): boolean {
  return roleMeetsFloor(role, "editor");
}

function isAppRole(value: unknown): value is AppRole {
  return typeof value === "string" && APP_ROLES.includes(value as AppRole);
}

export function resolveSessionRole(input: { role?: unknown }): AppRole | null {
  return isAppRole(input.role) ? input.role : null;
}

export function canAccessDev(role: AppRole | null | undefined): boolean {
  return roleMeetsFloor(role, "contributor");
}

export function canOpenEditorShell(role: AppRole | null | undefined): boolean {
  return roleMeetsFloor(role, "proofreader");
}

const PROOFREADER_PATHS = ["/api/dev/translation-suggestions", "/api/dev/translation-credit"];

export function editorPathFloor(pathname: string): RoleFloor {
  if (pathname === "/dev" || pathname.startsWith("/dev/")) return "proofreader";
  return PROOFREADER_PATHS.some((path) => pathname === path || pathname.startsWith(`${path}/`)) ? "proofreader" : "contributor";
}

export function canUseSelfProfileRoute(input: { email: unknown }): boolean {
  return typeof input.email === "string" && input.email.trim().length > 0;
}

export type DevRouteDecision =
  | {
      type: "allow";
      access: Exclude<AppRole, "viewer">;
    }
  | {
      type: "sign-in";
      callbackUrl: string;
    }
  | {
      type: "unauthorized";
      from: string;
      role: AppRole | null;
    };

export function getDevRouteDecision(input: {
  pathname: string;
  search?: string;
  email?: unknown;
  role?: unknown;
  floor?: RoleFloor;
}): DevRouteDecision {
  const callbackUrl = safeAuthReturnPath(`${input.pathname}${input.search ?? ""}`);

  if (!canUseSelfProfileRoute({ email: input.email })) {
    return {
      type: "sign-in",
      callbackUrl,
    };
  }

  const role = resolveSessionRole({ role: input.role });

  if (role && role !== "viewer" && roleMeetsFloor(role, input.floor ?? "contributor")) {
    return { type: "allow", access: role };
  }

  return {
    type: "unauthorized",
    role,
    from: callbackUrl,
  };
}

export function getRoleDisplayName(role: AppRole | null | undefined): string {
  if (!role) {
    return "No role";
  }
  if (role === "editor_translator") return "Editor + Translator";

  return role.charAt(0).toUpperCase() + role.slice(1);
}

export function getRoleFloorLockReason(role: AppRole | null | undefined, floor: RoleFloor): string | null {
  if (roleMeetsFloor(role, floor)) {
    return null;
  }

  return role ? `${getRoleDisplayName(floor)} role required` : "Sign in required";
}
