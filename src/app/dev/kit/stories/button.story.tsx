import { Fragment } from "react";

import { Icon } from "@/components/common/Icon";
import { Button } from "@/components/ui/button";

import { KitLink } from "../components/KitLink";
import type { StoryDef } from "../registry/types";

const BUTTON_VARIANTS = [
  "accent",
  "default",
  "secondary",
  "outline",
  "ghost",
  "link",
  "destructive",
  "ghostDestructive",
  "success",
  "warning",
] as const;

export const buttonStory: StoryDef = {
  id: "button",
  name: "Button",
  tier: "primitive",
  status: "stable",
  summary:
    "The single button primitive. Variants describe visual behaviour (tone, emphasis, shape, icon affordance), never a feature or route.",
  source: "src/components/ui/button.tsx",
  importLine: 'import { Button } from "@/components/ui/button";',
  exports: ["Button", "buttonVariants"],
  examples: [
    {
      label: "Primary actions",
      render: () => (
        <>
          <Button variant="accent">Save</Button>
          <Button variant="default">Default</Button>
          <Button variant="secondary">Secondary</Button>
        </>
      ),
    },
    {
      label: "Disabled",
      note: "An accent action that cannot run steps down to the outline recipe in every scheme and style, so it never reads as live. Say why it is off next to it.",
      render: () => (
        <>
          <Button variant="accent" disabled>
            Publish
          </Button>
          <Button variant="outline" disabled>
            Discard edits
          </Button>
          <Button variant="accent">Publish</Button>
        </>
      ),
    },
    {
      label: "Quiet",
      render: () => (
        <>
          <Button variant="ghost">Ghost</Button>
          <Button variant="outline">Outline</Button>
          <Button variant="link">Link</Button>
          <Button variant="link" asChild>
            <KitLink href="#tabs">View tabs</KitLink>
          </Button>
        </>
      ),
    },
    {
      label: "Status tones",
      render: () => (
        <>
          <Button variant="success">Confirm</Button>
          <Button variant="destructive">Delete</Button>
          <Button variant="ghostDestructive">Remove</Button>
        </>
      ),
    },
    {
      label: "Shape",
      note: 'shape="pill" rounds any variant. Filters, back links and toolbar triggers use it with secondary.',
      render: () => (
        <>
          <Button variant="secondary" shape="pill" size="pill">
            Secondary pill
          </Button>
          <Button variant="ghost" shape="pill" size="quiet">
            Ghost pill
          </Button>
          <Button variant="accent" size="pillLg">
            Accent pill
          </Button>
        </>
      ),
    },
    {
      label: "Selected",
      note: "One look for every selected button, shared with Toggle and Tabs. Pass selected with aria-pressed or aria-current.",
      render: () => (
        <>
          <Button variant="secondary" shape="pill" size="pill" selected aria-pressed>
            Name
          </Button>
          <Button variant="secondary" shape="pill" size="pill" aria-pressed={false}>
            Report count
          </Button>
          <Button variant="outline" selected aria-pressed>
            Notes
          </Button>
          <Button variant="ghost" size="icon" selected aria-pressed aria-label="Citations">
            <Icon icon="lucide:list" />
          </Button>
        </>
      ),
    },
    {
      label: "States",
      note: "Every variant at rest, selected and disabled. Check this block in each style and color scheme after changing a control.",
      full: true,
      render: () => (
        <div className="grid w-full grid-cols-[repeat(3,max-content)] items-center gap-2">
          {BUTTON_VARIANTS.map((variant) => (
            <Fragment key={variant}>
              <Button variant={variant}>{variant}</Button>
              <Button variant={variant} selected aria-pressed>
                selected
              </Button>
              <Button variant={variant} disabled>
                disabled
              </Button>
            </Fragment>
          ))}
        </div>
      ),
    },
    {
      label: "Sizes",
      render: () => (
        <>
          <Button variant="accent" size="sm">
            Small
          </Button>
          <Button variant="accent">Default</Button>
          <Button variant="accent" size="lg">
            Large
          </Button>
          <Button variant="accent" size="pillLg">
            Pill (CTA)
          </Button>
        </>
      ),
    },
    {
      label: "Icon affordances",
      render: () => (
        <>
          <Button variant="ghost" size="icon" aria-label="Add">
            <Icon icon="lucide:plus" />
          </Button>
        </>
      ),
    },
    {
      label: "Full-width row",
      background: "card",
      full: true,
      render: () => (
        <Button variant="row" size="listItem">
          Open the substance index
        </Button>
      ),
    },
  ],
  props: [
    {
      name: "variant",
      type: "see buttonVariants",
      default: '"default"',
      description: "Tone and emphasis only. Shape and selection are separate props.",
    },
    { name: "shape", type: '"control" | "pill"', default: '"control"', description: "Corner treatment." },
    {
      name: "selected",
      type: "boolean",
      default: "false",
      description: "The shared selected look. Pair it with aria-pressed or aria-current.",
    },
    { name: "size", type: "see buttonVariants", default: '"default"', description: "Height/padding scale." },
    {
      name: "asChild",
      type: "boolean",
      default: "false",
      description: "Render as the child element (e.g. a Next <Link>) via Radix Slot while keeping button styles.",
    },
  ],
  whenToUse: [
    "Any clickable action: primary, secondary, ghost, or icon-only.",
    "Links that should look like buttons (pass asChild and wrap a Link).",
  ],
  whenNotToUse: [
    "Feature-specific recipes: wrap Button in an owning component instead of adding a variant.",
    "Status/severity labels: use Badge.",
    "Show-more affordances: use ExpandButton.",
  ],
  notes: [
    "Variant names must stay primitive; ownership.test.ts blocks feature-named variants.",
  ],
};
