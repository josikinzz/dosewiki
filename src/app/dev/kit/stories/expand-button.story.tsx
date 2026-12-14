import { useId, useState, type ComponentProps } from "react";
import { ExpandButton, ExpandIndicator, ProseDisclosure } from "@/components/common/ExpandButton";

import type { StoryDef } from "../registry/types";

function ToggleExample({
  initiallyExpanded = false,
  ...props
}: Omit<ComponentProps<typeof ExpandButton>, "isExpanded" | "onToggle"> & { initiallyExpanded?: boolean }) {
  const [expanded, setExpanded] = useState(initiallyExpanded);
  return <ExpandButton {...props} isExpanded={expanded} onToggle={() => setExpanded(!expanded)} />;
}

function ProseExample() {
  const id = useId();
  const [open, setOpen] = useState(false);
  return (
    <p className="theme-text-secondary text-sm leading-relaxed">
      A short introduction can stand on its own.
      <span id={id} hidden={!open}> Longer explanations continue in the same paragraph.</span>
      <ProseDisclosure
        isExpanded={open}
        onToggle={() => setOpen(!open)}
        ariaControls={id}
        ariaLabel={open ? "Collapse introduction" : "Expand introduction"}
      />
    </p>
  );
}

export const expandButtonStory: StoryDef = {
  id: "expand-button",
  name: "ExpandButton",
  tier: "common",
  status: "stable",
  summary:
    "Use the same three dots and chevron for every in-place disclosure. The dots stay still as the chevron changes direction.",
  source: "src/components/common/ExpandButton.tsx",
  importLine: 'import { ExpandButton, ExpandIndicator, ProseDisclosure } from "@/components/common/ExpandButton";',
  exports: ["ExpandButton", "ExpandIndicator", "ProseDisclosure"],
  intents: [
    { family: "expand", need: "A standalone or inline reveal control: hidden-list counts, section previews", policy: "#disclosure" },
  ],
  examples: [
    {
      label: "Active variants",
      note: "Use faint for secondary details in a dense list.",
      render: () => (
        <>
          <ToggleExample variant="floating" label="More" />
          <ToggleExample variant="inline" label="Details" />
          <ToggleExample variant="chip" label="Show all" />
          <ToggleExample variant="card" label="Full history" />
          <ToggleExample variant="faint" label="History" />
        </>
      ),
    },
    {
      label: "Inline paragraph",
      note: "Keep the disclosure next to the last word. Give it an accessible name that identifies the hidden detail.",
      render: () => <ProseExample />,
    },
    {
      label: "Open and close",
      note: "The first button starts closed and the second starts open. Tap either twice to reverse the animation.",
      render: () => (
        <>
          <ToggleExample variant="floating" label="Sources" />
          <ToggleExample initiallyExpanded variant="floating" label="Sources" />
        </>
      ),
    },
    {
      label: "Count variant",
      note: "Keep the dots and chevron beside the signed count in both states.",
      render: () => (
        <>
          <ToggleExample variant="count" label="Effects" count={12} />
          <ToggleExample initiallyExpanded variant="count" label="Effects" count={12} />
        </>
      ),
    },
    {
      label: "Icon-only (no label)",
      note: "Without a label the button renders just the ellipsis + chevron indicator.",
      background: "card",
      render: () => (
        <>
          <ToggleExample variant="floating" />
          <ToggleExample initiallyExpanded variant="floating" />
        </>
      ),
    },
    {
      label: "ExpandIndicator (standalone)",
      note: "Place the indicator inside an existing trigger. The examples show both directions.",
      render: () => (
        <div className="flex flex-wrap items-center gap-4">
          <ExpandIndicator isExpanded={false} variant="inline" />
          <ExpandIndicator isExpanded variant="inline" />
          <ExpandIndicator isExpanded={false} variant="floating" />
          <ExpandIndicator isExpanded variant="card" />
        </div>
      ),
    },
  ],
  props: [
    { name: "isExpanded", type: "boolean", description: "Sets aria-expanded and points the chevron up when open or down when closed." },
    { name: "onToggle", type: "() => void", description: "Called on click to flip the expanded state." },
    {
      name: "variant",
      type: '"floating" | "inline" | "count" | "chip" | "card" | "faint" | "pill" | "compact" | "badge"',
      default: '"floating"',
      description: "Visual treatment. pill, compact, and badge are deprecated aliases of floating, inline, and chip.",
    },
    { name: "count", type: "number", description: "For the count variant, rendered as a signed +/- value." },
    { name: "label", type: "string", description: "Descriptive label shown before the indicator." },
    { name: "children", type: "ReactNode", description: "Custom content; for count it sits before the +/- value." },
    { name: "ariaLabel", type: "string", default: '"Expand/Collapse section"', description: "Accessible label override." },
    { name: "ariaControls", type: "string", description: "id of the region this button controls." },
    { name: "className", type: "string", description: "Extra classes merged via cn." },
  ],
  whenToUse: [
    "Show-more / collapse toggles on cards, badges, value rows, and section headers.",
    "Count-style expanders that surface how many extra items are hidden (count variant).",
  ],
  whenNotToUse: [
    "Primary page actions: use Button.",
    "Lists that stay open have no disclosure mark.",
  ],
  notes: [
    "ExpandButton renders a button with aria-expanded. Pass ariaControls to connect it to the region it toggles.",
    "Pass isExpanded to ExpandIndicator inside an existing button. Omit it inside a native summary so the browser controls the direction.",
    "Reduced motion switches the chevron immediately.",
    "pill, compact, and badge variants are deprecated; prefer floating, inline, and chip respectively.",
  ],
};
