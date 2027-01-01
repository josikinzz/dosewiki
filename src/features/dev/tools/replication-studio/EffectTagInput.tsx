"use client";

import { useEffect, useMemo, useState } from "react";

import { buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { TagToken } from "@/features/dev/components";
import { cn } from "@/lib/utils";

import type { StudioEffectOption } from "./replicationStudioModel";

export type EffectTagInputProps = {
  id: string;
  value: readonly string[];
  onChange: (next: string[]) => void;
  options: readonly StudioEffectOption[];
  placeholder?: string;
  disabled?: boolean;
};

const MAX_SUGGESTIONS = 8;

export function EffectTagInput({
  id,
  value,
  onChange,
  options,
  placeholder,
  disabled = false,
}: EffectTagInputProps) {
  const [draft, setDraft] = useState("");
  const [activeIndex, setActiveIndex] = useState(-1);
  const [open, setOpen] = useState(false);

  const nameBySlug = useMemo(
    () => new Map(options.map((option) => [option.slug, option.name])),
    [options],
  );

  const suggestions = useMemo(() => {
    const needle = draft.trim().toLowerCase();
    if (!needle) return [];
    return options
      .filter((option) => !value.includes(option.slug))
      .filter((option) => option.name.toLowerCase().includes(needle) || option.slug.includes(needle))
      .slice(0, MAX_SUGGESTIONS);
  }, [draft, options, value]);

  const expanded = open && suggestions.length > 0;
  const active = expanded ? suggestions[activeIndex] : undefined;
  const activeId = active ? `${id}-option-${active.slug}` : undefined;

  useEffect(() => {
    if (activeId) document.getElementById(activeId)?.scrollIntoView?.({ block: "nearest" });
  }, [activeId]);

  const addTag = (slug: string) => {
    if (!slug || value.includes(slug)) return;
    onChange([...value, slug]);
    setDraft("");
    setActiveIndex(-1);
    setOpen(false);
  };

  return (
    <div className="relative">
      <div
        className={cn(
          "flex flex-wrap items-center gap-1.5 rounded-card border border-[color:var(--editor-panel-border)] theme-replication-field p-2",
          disabled ? "opacity-60" : undefined,
        )}
      >
        {value.map((slug) => (
          <TagToken
            key={slug}
            variant="compact"
            label={nameBySlug.get(slug) ?? slug}
            disabled={disabled}
            removeLabel={`Remove tag ${nameBySlug.get(slug) ?? slug}`}
            onRemove={() => onChange(value.filter((entry) => entry !== slug))}
          />
        ))}
        <Input
          id={id}
          role="combobox"
          aria-expanded={expanded}
          aria-controls={expanded ? `${id}-suggestions` : undefined}
          aria-activedescendant={activeId}
          aria-autocomplete="list"
          autoComplete="off"
          disabled={disabled}
          value={draft}
          placeholder={placeholder ?? (value.length > 0 ? "Add effect" : "Type to search effects")}
          className="theme-elevation-none h-7 min-w-[10rem] flex-1 border-0 bg-transparent px-1 focus-visible:ring-0"
          onChange={(event) => {
            setDraft(event.target.value);
            setActiveIndex(-1);
            setOpen(true);
          }}
          onBlur={() => {
            setOpen(false);
            setActiveIndex(-1);
          }}
          onKeyDown={(event) => {
            if (event.key === "Enter" && expanded) {
              event.preventDefault();
              const picked = active ?? suggestions[0];
              if (picked) addTag(picked.slug);
              return;
            }
            if (event.key === "ArrowDown") {
              event.preventDefault();
              setOpen(true);
              setActiveIndex((index) => Math.min(index + 1, suggestions.length - 1));
              return;
            }
            if (event.key === "ArrowUp") {
              event.preventDefault();
              setOpen(true);
              setActiveIndex((index) => index < 0 ? suggestions.length - 1 : Math.max(index - 1, 0));
              return;
            }
            if (event.key === "Backspace" && draft.length === 0 && value.length > 0) {
              onChange(value.slice(0, -1));
              return;
            }
            if (event.key === "Escape" && expanded) {
              event.preventDefault();
              event.stopPropagation();
              setActiveIndex(-1);
              setOpen(false);
            }
          }}
        />
      </div>

      {expanded ? (
        <ul
          id={`${id}-suggestions`}
          role="listbox"
          aria-label="Matching effects"
          className="absolute z-20 mt-1 max-h-64 w-full overflow-y-auto rounded-card border border-[color:var(--editor-panel-border)] theme-replication-suggestions p-1"
        >
          {suggestions.map((option, index) => (
            // eslint-disable-next-line jsx-a11y/click-events-have-key-events -- Keyboard focus and selection stay on the combobox via aria-activedescendant.
            <li
              key={option.slug}
              id={`${id}-option-${option.slug}`}
              role="option"
              aria-selected={index === activeIndex}
              data-selected={index === activeIndex || undefined}
              className={buttonVariants({
                variant: "row",
                size: "listItem",
                className: "cursor-pointer justify-between",
              })}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => addTag(option.slug)}
            >
              <span className="truncate">{option.name}</span>
              <span className="theme-text-faint font-mono text-2xs">{option.slug}</span>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
