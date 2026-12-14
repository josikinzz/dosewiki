"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { EditorField, EditorPanel, EditorSelect } from "@/features/dev/components";
import type { TranslationRecordKind } from "@lib/translation/liveTranslation";
import { languageLabel } from "../glossary/glossaryModel";
import { ArticlePicker, PAGE_KINDS } from "../glossary/NarrativeReview";

export type PageSelection = { locale: string; kind: TranslationRecordKind; slug: string };

const routes = new Map<string, TranslationRecordKind>([
  ["substances", "article"], ["effects", "effect"], ["reports", "report"],
  ["articles", "library"], ["replications", "replication"], ["contributors", "profile"],
]);

export function parsePageAddress(value: string, kind: TranslationRecordKind) {
  const address = value.trim();
  try {
    const url = new URL(/^[\w.-]+\.(wiki|com)\//i.test(address) ? `https://${address}` : address, "https://dose.wiki");
    if (!/^https?:$/.test(url.protocol) || !/^(?:(?:www|zh|ru)\.)?(?:dose\.wiki|effectindex\.com)$/.test(url.hostname)) return null;
    const parts = url.pathname.replace(/^\/read\/[\w-]+\//, "/").replace(/^\/(ru|zh)\//, "/").split("/").filter(Boolean);
    const slug = decodeURIComponent(parts.pop() ?? "").trim();
    if (!slug || slug.length > 300 || /[/?#\\]/.test(slug) || parts.length > 1) return null;
    const pageKind = parts.length ? routes.get(parts[0]) : address.includes("/") ? "article" : kind;
    return pageKind ? { kind: pageKind, slug } : null;
  } catch {
    return null;
  }
}

export function PagePicker({ locales, selection, disabled, onSelect }: {
  locales: readonly string[];
  selection: PageSelection;
  disabled: boolean;
  onSelect: (page: PageSelection) => void;
}) {
  const { locale, kind } = selection;
  const searchable = PAGE_KINDS.find((entry) => entry.value === kind)?.search;
  const address = <AddressForm key={kind} kind={kind} disabled={disabled} onOpen={(page) => onSelect({ locale, ...page })} />;
  return (
    <EditorPanel className="overflow-visible space-y-3 p-4 sm:p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="theme-text-primary text-base font-semibold">Find a page</h3>
        {locales.length === 1 ? <span className="theme-text-secondary text-sm">{languageLabel(locale)}</span> : null}
      </div>
      <div className="grid gap-3 md:grid-cols-2 md:items-start">
        {locales.length > 1 ? (
          <EditorField label="Language">
            {(control) => <EditorSelect {...control} selectSize="sm" disabled={disabled} value={locale}
              onChange={(event) => onSelect({ locale: event.target.value, kind, slug: "" })}
              options={locales.map((code) => ({ value: code, label: languageLabel(code) }))} />}
          </EditorField>
        ) : null}
        <EditorField label="Kind of page">
          {(control) => <EditorSelect {...control} selectSize="sm" disabled={disabled} value={kind}
            onChange={(event) => onSelect({ locale, kind: event.target.value as TranslationRecordKind, slug: "" })}
            options={PAGE_KINDS.map((entry) => ({ value: entry.value, label: entry.label }))} />}
        </EditorField>
        <div className={locales.length > 1 ? "min-w-0 md:col-span-2" : "min-w-0"}>
          {searchable ? (
            <div className="space-y-1.5">
              <ArticlePicker key={`${locale}:${kind}`} locale={locale} kind={kind} disabled={disabled} onChoose={(slug) => onSelect({ locale, kind, slug })} />
              <p className="theme-text-muted text-xs">Choose a result to open the page.</p>
              <details className="space-y-2">
                <summary className="theme-text-secondary theme-focus-ring w-fit cursor-pointer text-sm hover:underline [@media(pointer:coarse)]:min-h-11 [@media(pointer:coarse)]:content-center">Use the page address instead</summary>
                {address}
              </details>
            </div>
          ) : address}
        </div>
      </div>
    </EditorPanel>
  );
}

function AddressForm({ kind, disabled, onOpen }: {
  kind: TranslationRecordKind;
  disabled: boolean;
  onOpen: (page: Pick<PageSelection, "kind" | "slug">) => void;
}) {
  const [value, setValue] = useState("");
  const [invalid, setInvalid] = useState(false);
  return (
    <form className="space-y-2" onSubmit={(event) => {
      event.preventDefault();
      const page = parsePageAddress(value, kind);
      setInvalid(!page);
      if (page && !disabled) onOpen(page);
    }}>
      <EditorField label="Page address" description="Paste the full page link or just the last part of its address."
        error={invalid ? "Enter a dose.wiki or Effect Index page address, or its final part." : undefined} errorLive>
        {(control) => (
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <Input {...control} inputSize="sm" className="min-w-0" value={value} disabled={disabled}
              onChange={(event) => { setValue(event.target.value); setInvalid(false); }} autoComplete="off" />
            <Button type="submit" variant="outline" size="sm" disabled={disabled || !value.trim()}>Open page</Button>
          </div>
        )}
      </EditorField>
    </form>
  );
}
