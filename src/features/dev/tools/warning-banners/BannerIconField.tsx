"use client";

import { isKnownWarningBannerIcon } from "@/data/warningBannerIconCatalog";
import { useId } from "react";
import iconOptions from "@/components/common/iconData.editor.generated.json";
import { Icon } from "@/components/common/Icon";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  WARNING_BANNER_ICON_SUGGESTIONS,
  WARNING_BANNER_LIMITS,
} from "@/data/substanceWarningBanners";
import { EditorField } from "@/features/dev/components";

const bannerIcons = Object.entries(iconOptions).filter(([name]) => isKnownWarningBannerIcon(name));

export type BannerIconFieldProps = {
  value: string;
  showError?: boolean;
  onBlur?: () => void;
  onChange: (icon: string) => void;
};

export function BannerIconField({ value, onChange, showError = true, onBlur }: BannerIconFieldProps) {
  const listId = useId();
  const trimmed = value.trim();
  const issue = !trimmed
    ? "Choose an icon for this banner."
    : !isKnownWarningBannerIcon(trimmed)
      ? "This name is missing from Josie Icons. Choose a local icon from the list."
      : null;

  const error = showError ? issue : null;
  return (
    <EditorField
      label="Icon"
      description="Search Josie Icons or enter a saved icon name."
      counter={issue ? `${trimmed.length}/${WARNING_BANNER_LIMITS.iconMaxLength}` : "Available locally"}
      error={error}
      tone={error ? "danger" : "default"}
    >
      {(controlProps) => (
        <div className="space-y-2">
          <Input
            {...controlProps}
            data-banner-field="icon"
            onBlur={onBlur}
            value={value}
            inputSize="sm"
            variant={error ? "error" : "default"}
            maxLength={WARNING_BANNER_LIMITS.iconMaxLength}
            spellCheck={false}
            autoCapitalize="none"
            autoCorrect="off"
            className="font-mono"
            list={listId}
            placeholder="lucide:wind"
            onChange={(event) => onChange(event.target.value)}
          />

          <datalist id={listId}>
            {bannerIcons.map(([name, label]) => <option key={name} value={name} label={label} />)}
          </datalist>
          <div className="flex flex-wrap gap-1.5">
            {WARNING_BANNER_ICON_SUGGESTIONS.map((suggestion) => (
              <Button
                key={suggestion.icon}
                type="button"
                variant="secondary" shape="pill" selected={trimmed === suggestion.icon}
                size="quiet"
                className="[@media(pointer:coarse)]:min-w-11"
                title={`${suggestion.hint}: ${suggestion.icon}`}
                aria-label={`Use ${suggestion.icon} (${suggestion.hint})`}
                aria-pressed={trimmed === suggestion.icon}
                onClick={() => onChange(suggestion.icon)}
              >
                <Icon icon={suggestion.icon} size={20} />
              </Button>
            ))}
          </div>
        </div>
      )}
    </EditorField>
  );
}
