import { Icon } from "@/components/common/Icon";

import type { StoryDef } from "../registry/types";

export const customIconsStory: StoryDef = {
  id: "custom-icons",
  name: "Custom icons",
  tier: "common",
  status: "stable",
  summary:
    "DoseWiki’s custom keys select the elf, benzene ring and rectal route drawings from the local Josie Icons collection.",
  source: "src/components/common/Icon.tsx",
  importLine: 'import { Icon } from "@/components/common/Icon";',
  exports: ["Icon"],
  examples: [
    {
      label: "All glyphs",
      render: () => (
        <div className="flex flex-wrap gap-6 text-[var(--theme-text-primary)]">
          {["custom:elf", "custom:benzene", "custom:rectal"].map((key) => (
            <div key={key} className="flex flex-col items-center gap-2">
              <Icon icon={key} size={32} />
              <span className="font-mono text-xs text-[var(--theme-text-muted)]">{key}</span>
            </div>
          ))}
        </div>
      ),
    },
    {
      label: "Sizing",
      render: () => (
        <div className="flex items-end gap-4 text-[var(--theme-text-primary)]">
          {[16, 24, 32, 48].map((size) => (
            <Icon key={size} icon="custom:benzene" size={size} />
          ))}
        </div>
      ),
    },
    {
      label: "Colour via currentColor",
      note: "Each outline inherits the text colour.",
      background: "card",
      render: () => (
        <div className="flex items-center gap-6">
          <Icon icon="custom:elf" size={32} className="text-[var(--theme-text-primary)]" />
          <Icon icon="custom:elf" size={32} className="text-[var(--theme-text-muted)]" />
          <Icon icon="custom:elf" size={32} className="text-[var(--theme-accent)]" />
          <Icon icon="custom:elf" size={32} className="text-[var(--theme-danger-text)]" />
        </div>
      ),
    },
    {
      label: "Inline with label",
      render: () => (
        <span className="inline-flex items-center gap-2 text-sm text-[var(--theme-text-secondary)]">
          <Icon icon="custom:rectal" size={20} />
          Rectal
        </span>
      ),
    },
  ],
  props: [
    {
      name: "icon",
      type: '"custom:elf" | "custom:benzene" | "custom:rectal"',
      description: "Use the full key, including its prefix.",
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
      description: "Text colour utilities tint the outline.",
    },
  ],
  whenToUse: [
    "Domain-specific symbols in category headings and route badges.",
  ],
  whenNotToUse: [
    "Substance structures that need the molecule renderer.",
  ],
};
