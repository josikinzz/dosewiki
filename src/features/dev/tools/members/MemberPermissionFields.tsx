"use client";

import { EditorCheckbox } from "@/features/dev/components";
import { managedRoleFor, roleMeetsFloor, type AppRole, type ManagedRole } from "@/lib/auth/roles";
import translationLocaleNames from "@/i18n/translationLocaleNames.json";

const LANGUAGES = Object.entries(translationLocaleNames).sort(([, left], [, right]) => left.localeCompare(right));

export type MemberPermissionChange = { role: ManagedRole; glossaryLocales: string[]; proofreadLocales: string[] };

export function MemberPermissionFields({ role, glossaryLocales, proofreadLocales, onChange, disabled, label }: {
  role: AppRole;
  glossaryLocales: readonly string[];
  proofreadLocales: readonly string[];
  onChange: (change: MemberPermissionChange) => void;
  disabled?: boolean;
  label: string;
}) {
  const editor = roleMeetsFloor(role, "editor");
  const translator = roleMeetsFloor(role, "translator");
  const contributor = roleMeetsFloor(role, "contributor");
  const change = (nextRole: ManagedRole, nextGlossary: readonly string[], nextProofread: readonly string[] = proofreadLocales) => onChange({
    role: nextRole,
    glossaryLocales: [...nextGlossary],
    proofreadLocales: nextProofread.filter((locale) => !(roleMeetsFloor(nextRole, "translator") && nextGlossary.includes(locale))),
  });
  return (
    <fieldset disabled={disabled} className="min-w-0 space-y-3" aria-label={label}>
      <legend className="theme-text-secondary text-sm font-medium">Roles</legend>
      <div className="flex flex-wrap gap-3">
        <EditorCheckbox label="Editor" checked={editor} onChange={(event) => change(managedRoleFor(event.target.checked, translator, contributor), glossaryLocales)} />
        <EditorCheckbox label="Translator" checked={translator} onChange={(event) => change(managedRoleFor(editor, event.target.checked, contributor), event.target.checked ? glossaryLocales : [])} />
        {!editor && !translator ? (
          <EditorCheckbox label="Contributor" checked={contributor} onChange={(event) => change(managedRoleFor(false, false, event.target.checked), [])} />
        ) : null}
      </div>
      {translator ? (
        <fieldset className="space-y-2">
          <legend className="theme-text-secondary text-sm font-medium">Approved glossary languages</legend>
          <div className="grid grid-cols-2 gap-x-3 gap-y-2 sm:grid-cols-3">
            {LANGUAGES.map(([locale, name]) => (
              <EditorCheckbox key={locale} label={`${name} (${locale})`} checked={glossaryLocales.includes(locale)} onChange={(event) => change(managedRoleFor(editor, translator, contributor), event.target.checked ? [...glossaryLocales, locale] : glossaryLocales.filter((value) => value !== locale))} />
            ))}
          </div>
          {glossaryLocales.length === 0 && <p className="theme-warning-text-strong text-xs">Choose at least one language before saving.</p>}
        </fieldset>
      ) : null}
      <fieldset className="space-y-2">
        <legend className="theme-text-secondary text-sm font-medium">Proofreading languages</legend>
        <p className="theme-text-faint text-xs">A proofreader suggests corrections; a translator of that language accepts them before readers see anything.</p>
        <div className="grid grid-cols-2 gap-x-3 gap-y-2 sm:grid-cols-3">
          {LANGUAGES.filter(([locale]) => !(translator && glossaryLocales.includes(locale))).map(([locale, name]) => (
            <EditorCheckbox key={locale} label={`${name} (${locale})`} checked={proofreadLocales.includes(locale)} onChange={(event) => change(managedRoleFor(editor, translator, contributor), glossaryLocales, event.target.checked ? [...proofreadLocales, locale] : proofreadLocales.filter((value) => value !== locale))} />
          ))}
        </div>
        {role === "proofreader" && proofreadLocales.length === 0 ? <p className="theme-warning-text-strong text-xs">Choose at least one language before saving.</p> : null}
      </fieldset>
      {!editor && !translator ? (
        <p className="theme-text-faint text-xs">
          {contributor
            ? `Contributor: their own profile, playlists and trip reports${proofreadLocales.length ? ", with proofreading" : ""}.`
            : "Proofreader only: suggestions and their own credit setting, no other editor tool."}
        </p>
      ) : null}
    </fieldset>
  );
}
