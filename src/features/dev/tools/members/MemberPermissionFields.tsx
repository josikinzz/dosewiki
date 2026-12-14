"use client";

import { useId, useRef, useState } from "react";
import { ExpandIndicator } from "@/components/common/ExpandButton";
import { Button } from "@/components/ui/button";
import { EditorCheckbox } from "@/features/dev/components";
import { ROLE_DESCRIPTIONS } from "@/lib/auth/roleDescriptions";
import { approvedGlossaryLocales, approvedProofreadLocales, managedRoleFor, roleMeetsFloor, type ManagedRole } from "@/lib/auth/roles";
import translationLocaleNames from "@/i18n/translationLocaleNames.json";
import { formatLocaleNames } from "./membersModel";

const LANGUAGES = Object.entries(translationLocaleNames).sort(([, left], [, right]) => left.localeCompare(right));

export type MemberPermissionChange = { role: ManagedRole; glossaryLocales: string[]; proofreadLocales: string[] };

function initialDraft({ role, glossaryLocales, proofreadLocales }: MemberPermissionChange) {
  return {
    contributor: role !== "proofreader",
    editor: roleMeetsFloor(role, "editor"),
    translator: roleMeetsFloor(role, "translator"),
    glossaryLocales,
    proofreadLocales,
  };
}

export function usePermissionDraft(initial: MemberPermissionChange) {
  const [draft, setDraft] = useState(() => initialDraft(initial));
  // Keep explicit choices while a higher role temporarily overrides them.
  const role = managedRoleFor(draft.editor, draft.translator, draft.contributor);
  const grant = {
    role,
    glossaryLocales: approvedGlossaryLocales({ ...draft, role }),
    proofreadLocales: approvedProofreadLocales({ ...draft, role }),
  };
  const hint = draft.translator && !grant.glossaryLocales.length
    ? "Choose at least one translation language for a Translator."
    : role === "proofreader" && !grant.proofreadLocales.length
      ? "Choose at least one proofreading language for a Proofreader."
      : null;
  return { draft, setDraft, grant, hint, discard: () => setDraft(initialDraft(initial)) };
}

export type ShowRoles = (origin: HTMLFieldSetElement) => void;

export function MemberPermissionFields({ permissions, disabled, label, onShowRoles }: {
  permissions: ReturnType<typeof usePermissionDraft>;
  disabled?: boolean;
  label: string;
  onShowRoles?: ShowRoles;
}) {
  const { draft, setDraft, grant } = permissions;
  const { role, glossaryLocales, proofreadLocales } = grant;
  const { editor, translator, contributor } = draft;
  const fieldset = useRef<HTMLFieldSetElement>(null);
  const baseName = useId();
  const proofreadId = useId();
  const [expanded, setExpanded] = useState(false);
  const required = role === "proofreader";
  const languageGrid = (key: "glossaryLocales" | "proofreadLocales") => (
    <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,11rem),1fr))] gap-x-3 gap-y-2">
      {LANGUAGES.filter(([locale]) => key === "glossaryLocales" || !glossaryLocales.includes(locale)).map(([locale, name]) => (
        <EditorCheckbox
          key={locale}
          label={`${name} (${locale})`}
          checked={grant[key].includes(locale)}
          onChange={(event) => setDraft({
            ...draft,
            [key]: event.target.checked ? [...draft[key], locale] : draft[key].filter((value) => value !== locale),
          })}
        />
      ))}
    </div>
  );
  return (
    <fieldset ref={fieldset} tabIndex={-1} disabled={disabled} className="theme-focus-ring min-w-0 scroll-mt-24 space-y-3" aria-label={label}>
      <legend className="theme-text-secondary flex w-full flex-wrap items-baseline justify-between gap-2 text-sm font-medium">
        Roles
        {onShowRoles ? (
          <Button type="button" variant="link" size="auto" className="text-xs [@media(pointer:coarse)]:min-h-11" onClick={() => fieldset.current && onShowRoles(fieldset.current)}>
            What each role can do
          </Button>
        ) : null}
      </legend>
      <div className="flex flex-wrap gap-x-4 gap-y-2">
        <EditorCheckbox label="Editor" checked={editor} onChange={(event) => setDraft({ ...draft, editor: event.target.checked })} />
        <EditorCheckbox label="Translator" checked={translator} onChange={(event) => setDraft({ ...draft, translator: event.target.checked })} />
      </div>
      {editor || translator ? (
        <div className="space-y-1">
          <p className="theme-text-secondary text-sm">
            Includes Contributor access. Removing {editor && translator ? "both roles" : "this role"} restores {contributor ? "Contributor" : "Proofreader only"}.
          </p>
          <Button
            type="button"
            variant="link"
            size="auto"
            className="text-xs [@media(pointer:coarse)]:min-h-11"
            onClick={() => {
              setDraft({ ...draft, contributor: false, editor: false, translator: false });
              fieldset.current?.focus();
            }}
          >
            Switch to Proofreader only
          </Button>
        </div>
      ) : (
        <div className="flex flex-wrap gap-x-4 gap-y-2">
          {([true, false] as const).map((choice) => (
            <label key={String(choice)} className="theme-text-secondary flex cursor-pointer items-center gap-2 text-sm font-medium [@media(pointer:coarse)]:min-h-11">
              <input type="radio" name={baseName} className="theme-focus-ring-tight size-4" checked={contributor === choice} onChange={() => setDraft({ ...draft, contributor: choice })} />
              {choice ? "Contributor" : "Proofreader only"}
            </label>
          ))}
        </div>
      )}
      <p className="theme-text-muted text-xs">
        {role === "contributor" ? "Can edit their own profile, playlists and trip reports." : ROLE_DESCRIPTIONS[role].summary}
      </p>
      {translator ? (
        <fieldset className="min-w-0 space-y-2">
          <legend className="theme-text-secondary text-sm font-medium">Approved glossary languages</legend>
          {languageGrid("glossaryLocales")}
        </fieldset>
      ) : null}
      <fieldset className="min-w-0 space-y-2">
        <legend className="theme-text-secondary text-sm font-medium">
          {required ? "Proofreading languages" : (
            <Button type="button" size="auto" variant="link" className="gap-2 whitespace-normal text-left text-sm [@media(pointer:coarse)]:min-h-11" aria-expanded={expanded} aria-controls={proofreadId} onClick={() => setExpanded(!expanded)}>
              Proofreading languages (optional)
              <ExpandIndicator isExpanded={expanded} />
            </Button>
          )}
        </legend>
        {!required && !expanded && proofreadLocales.length > 0 ? (
          <p className="theme-text-secondary text-sm">{formatLocaleNames(proofreadLocales)}</p>
        ) : null}
        <div id={proofreadId} hidden={!required && !expanded} className="space-y-2">
          <p className="theme-text-faint text-xs">A translator must accept each suggested correction before readers see it.</p>
          {glossaryLocales.length === LANGUAGES.length
            ? <p className="theme-text-muted text-xs">All languages are already selected for translation.</p>
            : languageGrid("proofreadLocales")}
        </div>
      </fieldset>
    </fieldset>
  );
}
