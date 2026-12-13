import { Icon } from "@/components/common/Icon";

import type { StoryDef } from "../registry/types";

export const iconStory: StoryDef = {
  id: "icon",
  name: "Icon",
  tier: "common",
  status: "stable",
  summary:
    "Renders a self-hosted Josie Icons drawing as an aria-hidden SVG that inherits the text color.",
  source: "src/components/common/Icon.tsx",
  importLine: 'import { Icon } from "@/components/common/Icon";',
  exports: ["Icon"],
  examples: [
    {
      label: "Interface icons",
      note: "Existing lucide: keys select drawings from Josie Icons.",
      render: () => (
        <div className="flex items-center gap-4 text-[var(--theme-text-primary)]">
          <Icon icon="lucide:search" />
          <Icon icon="lucide:flask-conical" />
          <Icon icon="lucide:triangle-alert" />
          <Icon icon="lucide:book-open" />
          <Icon icon="lucide:external-link" />
        </div>
      ),
    },
    {
      label: "Other supported keys",
      note: "The only supported mdi aliases are mdi:home, mdi:pill and mdi:molecule.",
      render: () => (
        <div className="flex items-center gap-4 text-[var(--theme-text-primary)]">
          <Icon icon="mdi:home" />
          <Icon icon="mdi:pill" />
          <Icon icon="mdi:molecule" />
        </div>
      ),
    },
    {
      label: "Custom icons",
      note: "The custom: keys also resolve locally.",
      render: () => (
        <div className="flex items-center gap-4 text-[var(--theme-text-primary)]">
          <Icon icon="custom:benzene" />
          <Icon icon="custom:rectal" />
          <Icon icon="custom:elf" />
        </div>
      ),
    },
    {
      label: "Sizing",
      note: "size accepts a number (px) or any CSS length string.",
      render: () => (
        <div className="flex items-end gap-4 text-[var(--theme-text-primary)]">
          <Icon icon="lucide:flask-conical" size={16} />
          <Icon icon="lucide:flask-conical" size={24} />
          <Icon icon="lucide:flask-conical" size={40} />
          <Icon icon="lucide:flask-conical" size="3rem" />
        </div>
      ),
    },
    {
      label: "Inherits color via className",
      note: "Icons paint with currentColor, so set text color on the icon or a parent.",
      background: "card",
      render: () => (
        <div className="flex items-center gap-4">
          <Icon icon="lucide:circle-check" className="text-[var(--theme-success-text)]" />
          <Icon icon="lucide:triangle-alert" className="text-[var(--theme-warning-text)]" />
          <Icon icon="lucide:octagon-x" className="text-[var(--theme-danger-text)]" />
          <Icon icon="lucide:info" className="text-[var(--theme-text-muted)]" />
        </div>
      ),
    },
    {
      label: "Inline with text",
      note: "Pairs cleanly with a label inside buttons, badges, and headings.",
      background: "card",
      render: () => (
        <span className="inline-flex items-center gap-2 text-sm font-medium text-[var(--theme-text-primary)]">
          <Icon icon="lucide:search" size={16} />
          Search substances
        </span>
      ),
    },
  ],
  props: [
    {
      name: "icon",
      type: "string (IconName)",
      description:
        'Prefixed icon name, e.g. "lucide:search", "mdi:home", or "custom:benzene".',
    },
    {
      name: "size",
      type: "number | string",
      default: "24",
      description: "Width and height in pixels or a CSS length.",
    },
    {
      name: "className",
      type: "string",
      description: "Text color utilities on the SVG tint the icon via currentColor.",
    },
  ],
  whenToUse: [
    "Inline icons in navigation, buttons, badges, headings and metadata.",
    'Project glyphs such as "custom:benzene".',
  ],
  whenNotToUse: [
    "Standalone icons that need their own accessible label.",
    "Large illustrations or molecule renders that need a dedicated asset.",
  ],
  notes: [
    'Icons are aria-hidden. Add visible text or an aria-label to the interactive wrapper.',
    "Paints with currentColor, so color comes from the className or an ancestor text color.",
    'Only keys in the local collection resolve. The renderer never requests icons from an external service.',
  ],
};
