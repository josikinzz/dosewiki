"use client";

import { useEffect, useMemo, useRef, useState } from "react";

import { Icon } from "@/components/common/Icon";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SchemeToggle } from "@/features/appearance/SchemeToggle";
import { StylePicker } from "@/features/appearance/StylePicker";
import { EditorBackLink } from "@/features/dev/components";
import { cn } from "@/lib/utils";
import { iconSlug } from "@/utils/josieIcons";

import { iconFamilyOf, type IconDrawing, type IconFamilyId, type IconLibraryData } from "./iconFamilies";
import { zipTextFiles } from "./iconZip";

const FAMILIES: readonly { id: IconFamilyId; label: string; detail: string }[] = [
  { id: "dose", label: "Dose.wiki", detail: "Substances, classes, targets, routes and page sections" },
  { id: "site", label: "Interface", detail: "Buttons, menus and status marks" },
];
async function fetchText(url: string): Promise<string> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url} answered ${response.status}`);
  return response.text();
}

async function downloadAll({ version, sprite: spriteUrl, drawings }: IconLibraryData) {
  const [sprite, license] = await Promise.all([
    fetchText(spriteUrl),
    fetchText("/icons/LICENSE.txt"),
  ]);
  const files: Record<string, string> = { "LICENSE.txt": license };
  for (const [, slug, shapes] of sprite.matchAll(/<symbol id="([a-z0-9-]+)" viewBox="0 0 24 24">(.+)<\/symbol>/g)) {
    if (!iconFamilyOf(slug)) continue;
    files[`${slug}.svg`] =
      `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24">${shapes}</svg>\n`;
  }
  if (Object.keys(files).length !== drawings.length + 1) throw new Error("The sprite does not match the icon catalog");
  const url = URL.createObjectURL(zipTextFiles(files));
  const link = document.createElement("a");
  link.href = url;
  link.download = `dosewiki-icons-${version}.zip`;
  link.click();
  URL.revokeObjectURL(url);
}

function DownloadAllButton({ data }: { data: IconLibraryData }) {
  const [state, setState] = useState<"idle" | "busy" | "failed">("idle");
  return (
    <div className="flex flex-wrap items-center gap-3">
      <Button
        type="button"
        variant="secondary"
        size="sm"
        disabled={state === "busy"}
        onClick={async () => {
          setState("busy");
          try {
            await downloadAll(data);
            setState("idle");
          } catch {
            setState("failed");
          }
        }}
      >
        <Icon icon="lucide:download" />
        Download all {data.drawings.length} as .zip
      </Button>
      <span role="status" className="text-xs text-[var(--theme-danger-text)]">
        {state === "failed" ? "The download failed. Try again." : ""}
      </span>
    </div>
  );
}

function CopyRow({ value, note }: { value: string; note?: string }) {
  const [state, setState] = useState<"" | "Copied" | "Copy failed">("");
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setState("Copied");
    } catch {
      setState("Copy failed");
    }
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setState(""), 2000);
  };

  return (
    <button
      type="button"
      onClick={copy}
      title="Copy"
      className="theme-focus-ring theme-text-secondary flex w-full min-w-0 items-center gap-2 rounded-control bg-dose-surface-muted px-2 py-1 text-left text-xs hover:text-dose-accent-strong [@media(pointer:coarse)]:py-2.5"
    >
      <span className="min-w-0 flex-1">
        <code className="wrap-anywhere">{value}</code>
        {note ? <span className="theme-text-muted block">{note}</span> : null}
      </span>
      <span role="status" className="shrink-0">
        {state || <Icon icon="lucide:copy" size={14} />}
      </span>
    </button>
  );
}

function Details({ drawing, onClose }: { drawing: IconDrawing; onClose: () => void }) {
  const panel = useRef<HTMLElement>(null);
  useEffect(() => panel.current?.focus({ preventScroll: true }), []);
  const browserKey = drawing.keys.find((key) => iconSlug(key) === drawing.slug);
  const catalogOnly = drawing.keys.some((key) => iconSlug(key) !== drawing.slug);
  return (
    <section
      ref={panel}
      tabIndex={-1}
      aria-label="Selected icon"
      className="theme-text-primary outline-none fixed inset-x-0 bottom-0 z-20 flex max-h-[55dvh] flex-col gap-3 overflow-y-auto overscroll-contain rounded-t-card border border-[var(--theme-border-subtle)] bg-[var(--theme-body-bg)] p-4 shadow-lg lg:static lg:max-h-none lg:min-h-0 lg:rounded-card lg:p-3 lg:shadow-none"
    >
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <h2 className="text-sm font-semibold wrap-anywhere">{drawing.label}</h2>
          <p className="theme-text-muted text-xs wrap-anywhere">{drawing.slug}</p>
        </div>
        <Button type="button" variant="iconClose" size="icon" aria-label="Close icon details" onClick={onClose}>
          <Icon icon="lucide:x" />
        </Button>
      </div>
      <div className="flex flex-wrap items-end gap-4 rounded-control bg-dose-surface-muted p-3">
        {[16, 24, 32, 48].map((size) => (
          <Icon key={size} icon={`josie:${drawing.slug}`} size={size} />
        ))}
        <Icon icon={`josie:${drawing.slug}`} size={48} className="text-dose-accent-strong" />
      </div>
      <div className="flex flex-col gap-1">
        <h3 className="type-meta-label theme-text-muted">
          {drawing.keys.length === 1 ? "Key" : `${drawing.keys.length} keys`}
        </h3>
        {drawing.keys.map((key) => (
          <CopyRow key={key} value={key} note={iconSlug(key) === drawing.slug ? undefined : "Catalog only"} />
        ))}
        {catalogOnly ? (
          <p className="theme-text-muted text-xs leading-relaxed">
            Catalog-only keys resolve on the server. In the browser and in editor icon fields, use the direct
            reference.
          </p>
        ) : null}
        <h3 className="type-meta-label theme-text-muted mt-2">Direct reference</h3>
        <CopyRow value={`josie:${drawing.slug}`} />
        <CopyRow value={`<Icon icon="${browserKey ?? `josie:${drawing.slug}`}" />`} />
      </div>
    </section>
  );
}

export function IconLibrary({ data }: { data: IconLibraryData }) {
  const { drawings } = data;
  const keyCount = useMemo(() => drawings.reduce((total, drawing) => total + drawing.keys.length, 0), [drawings]);
  const haystacks = useMemo(
    () => new Map(drawings.map((drawing) => [drawing.slug, [drawing.slug, drawing.label, ...drawing.keys].join(" ").toLowerCase()])),
    [drawings],
  );
  const [query, setQuery] = useState("");
  const [family, setFamily] = useState<IconFamilyId | "all">("all");
  const [selected, setSelected] = useState<IconDrawing | null>(null);
  const filterRef = useRef<HTMLInputElement>(null);

  const terms = useMemo(() => query.toLowerCase().split(/\s+/).filter(Boolean), [query]);
  const matches = useMemo(
    () => drawings.filter((drawing) => terms.every((term) => haystacks.get(drawing.slug)?.includes(term))),
    [drawings, haystacks, terms],
  );
  const groups = useMemo(
    () =>
      FAMILIES.map((entry) => ({
        ...entry,
        drawings: matches.filter((drawing) => iconFamilyOf(drawing.slug) === entry.id),
      })),
    [matches],
  );
  const shown = groups.filter((group) => (family === "all" || group.id === family) && group.drawings.length > 0);
  const count = shown.reduce((total, group) => total + group.drawings.length, 0);

  function closeDetails() {
    const slug = selected?.slug;
    setSelected(null);
    if (slug) document.querySelector<HTMLElement>(`[data-icon-slug="${slug}"]`)?.focus();
  }

  function clearFilter() {
    setQuery("");
    filterRef.current?.focus();
  }

  return (
    <div className="theme-text-primary min-h-dvh bg-[var(--theme-body-bg)]">
      <div className="mx-auto flex max-w-[1400px] flex-col gap-6 px-4 py-4 sm:px-6 lg:flex-row lg:gap-10 lg:px-8 lg:py-8">
        <aside
          aria-label="Icon library controls"
          className="flex min-w-0 flex-col gap-3 lg:sticky lg:top-[calc(var(--site-header-height)+1rem)] lg:h-[calc(100dvh-var(--site-header-height)-2rem)] lg:w-72 lg:shrink-0 lg:overflow-y-auto lg:overscroll-contain lg:pr-1"
        >
          <EditorBackLink className="theme-focus-ring self-start rounded-control" />
          <label className="type-control-label theme-text-secondary -mb-1" htmlFor="icon-filter">Search icons</label>
          <div className="relative">
            <Icon icon="lucide:search" size={16} className="theme-text-muted pointer-events-none absolute top-1/2 left-3 -translate-y-1/2" />
            <Input
              ref={filterRef}
              type="search"
              inputSize="sm"
              id="icon-filter"
              placeholder="Name, slug or key…"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Escape" && query) clearFilter();
              }}
              className="pr-11 pl-9"
            />
            {query ? (
              <Button type="button" variant="iconClose" size="icon" aria-label="Clear search" className="absolute top-0 right-0" onClick={clearFilter}>
                <Icon icon="lucide:x" />
              </Button>
            ) : null}
          </div>
          <div role="group" aria-label="Icon family" className="flex flex-wrap gap-1.5">
            {[{ id: "all" as const, label: "All", drawings: matches }, ...groups].map((group) => (
              <Button
                key={group.id}
                type="button"
                size="sm"
                variant={family === group.id ? "toggleActive" : "toggleInactive"}
                aria-pressed={family === group.id}
                onClick={() => setFamily(group.id)}
              >
                {group.label}
                <span className="tabular-nums opacity-70">{group.drawings.length}</span>
              </Button>
            ))}
          </div>
          <div className="grid w-full grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)] items-center gap-3 sm:max-w-[22rem] lg:grid-cols-1 lg:gap-2">
            <StylePicker />
            <SchemeToggle />
          </div>
          {selected ? <Details key={selected.slug} drawing={selected} onClose={closeDetails} /> : (
            <p className="theme-text-muted hidden text-xs leading-relaxed lg:block">
              Select an icon to see its keys and sizes.
            </p>
          )}
        </aside>
        <main id="main-content" className={cn("flex min-w-0 flex-1 flex-col gap-7 pb-12", selected && "max-lg:pb-[60dvh]")}>
          <header className="flex flex-col gap-1">
            <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
              <h1 className="type-doc-title">Icon library</h1>
              <span role="status" className="theme-text-muted text-sm tabular-nums">
                {count === drawings.length ? `${count} icons` : `${count} of ${drawings.length} icons`}
              </span>
            </div>
            <p className="theme-text-secondary max-w-[72ch] text-sm leading-relaxed">
              The dose.wiki and interface drawings in the site sprite, synced from Josie Icons {data.version}. {keyCount} keys
              point at these drawings. ESEI and DMTx drawings are left out.
            </p>
            <div className="mt-2">
              <DownloadAllButton data={data} />
            </div>
          </header>
          {shown.length === 0 ? (
            <p className="theme-text-secondary text-sm">
              No icons match “{query}”.{" "}
              <Button type="button" variant="textLink" onClick={clearFilter}>Clear search</Button>
            </p>
          ) : null}
          {shown.map((group) => (
            <section key={group.id} aria-labelledby={`icons-${group.id}`} className="flex flex-col gap-3">
              <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
                <h2 id={`icons-${group.id}`} className="text-base font-semibold">{group.label}</h2>
                <span className="theme-text-muted text-xs tabular-nums">{group.drawings.length}</span>
                <span className="theme-text-muted text-xs">{group.detail}</span>
              </div>
              <ul className="grid grid-cols-[repeat(auto-fill,minmax(6.5rem,1fr))] gap-1.5">
                {group.drawings.map((drawing) => (
                  <li key={drawing.slug} className="[contain-intrinsic-size:auto_5.5rem] [content-visibility:auto]">
                    <button
                      type="button"
                      data-icon-slug={drawing.slug}
                      aria-pressed={selected?.slug === drawing.slug}
                      onClick={() => setSelected(selected?.slug === drawing.slug ? null : drawing)}
                      className="theme-focus-ring theme-text-secondary flex h-full w-full flex-col items-center gap-2 rounded-control px-1.5 py-3 text-center hover:bg-dose-surface-muted hover:text-dose-accent-strong aria-pressed:bg-dose-surface-muted aria-pressed:text-dose-accent-strong"
                    >
                      <Icon icon={`josie:${drawing.slug}`} size={28} className="theme-text-primary shrink-0" />
                      <span className="line-clamp-2 text-[0.6875rem] leading-tight wrap-anywhere">{drawing.label}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </main>
      </div>
    </div>
  );
}
