import { useState, type ReactNode } from "react";
import { Icon } from "@/components/common/Icon";
import { Button } from "@/components/ui/button";
import {
  Command,
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
  CommandShortcut,
} from "@/components/ui/command";

import type { StoryDef } from "../registry/types";

// cmdk scrolls the selected option and its group heading into view on mount.
// Start without a matching option so a lazy example cannot scroll the page.
function InlinePalette({ label, children }: { label: string; children: ReactNode }) {
  return (
    <Command defaultValue="__unselected__" className="h-auto self-start" label={label}>
      {children}
    </Command>
  );
}

function EmptyPalette() {
  const [query, setQuery] = useState("calendar");
  return (
    <InlinePalette label="Find a setting">
      <CommandInput value={query} onValueChange={setQuery} placeholder="Find a setting…" />
      <CommandList>
        <CommandEmpty>No settings found.</CommandEmpty>
        <CommandGroup heading="Settings">
          <CommandItem>Appearance</CommandItem>
          <CommandItem>Language</CommandItem>
        </CommandGroup>
      </CommandList>
    </InlinePalette>
  );
}

function ModalPalette() {
  const [open, setOpen] = useState(false);
  const [choice, setChoice] = useState("");
  return (
    <div className="flex flex-wrap items-center gap-3">
      <Button variant="outline" onClick={() => setOpen(true)}>Open command palette</Button>
      <span role="status" className="theme-text-secondary text-sm">{choice}</span>
      <CommandDialog open={open} onOpenChange={setOpen}>
        <CommandInput placeholder="Search commands…" />
        <CommandList>
          <CommandEmpty>No commands found.</CommandEmpty>
          <CommandGroup heading="Library">
            {["Browse substances", "Browse effects", "Browse reports"].map((label) => (
              <CommandItem
                key={label}
                onSelect={() => {
                  setChoice(label);
                  setOpen(false);
                }}
              >
                {label}
              </CommandItem>
            ))}
          </CommandGroup>
        </CommandList>
      </CommandDialog>
    </div>
  );
}

export const commandStory: StoryDef = {
  id: "command",
  name: "Command",
  tier: "primitive",
  status: "stable",
  summary:
    "A cmdk-based command palette / fuzzy-filter list primitive. Compose Input, List, Group, Item, and Separator into searchable menus and quick-switchers.",
  source: "src/components/ui/command.tsx",
  importLine:
    'import { Command, CommandDialog, CommandInput, CommandList, CommandEmpty, CommandGroup, CommandItem, CommandSeparator, CommandShortcut } from "@/components/ui/command";',
  exports: [
    "Command",
    "CommandDialog",
    "CommandInput",
    "CommandList",
    "CommandEmpty",
    "CommandGroup",
    "CommandItem",
    "CommandShortcut",
    "CommandSeparator",
  ],
  examples: [
    {
      label: "Searchable palette",
      note: "Full composition. Type to fuzzy-filter the grouped items.",
      background: "plain",
      render: () => (
        <InlinePalette label="Search commands">
          <CommandInput placeholder="Type a command or search…" />
          <CommandList>
            <CommandEmpty>No results found.</CommandEmpty>
            <CommandGroup heading="Suggestions">
              <CommandItem value="calendar">
                <Icon icon="lucide:calendar" />
                <span>Calendar</span>
              </CommandItem>
              <CommandItem value="emoji">
                <Icon icon="lucide:smile" />
                <span>Search emoji</span>
              </CommandItem>
            </CommandGroup>
            <CommandSeparator />
            <CommandGroup heading="Settings">
              <CommandItem value="profile">
                <Icon icon="lucide:user" />
                <span>Profile</span>
                <CommandShortcut>⌘P</CommandShortcut>
              </CommandItem>
              <CommandItem value="settings">
                <Icon icon="lucide:settings" />
                <span>Settings</span>
                <CommandShortcut>⌘S</CommandShortcut>
              </CommandItem>
            </CommandGroup>
          </CommandList>
        </InlinePalette>
      ),
    },
    {
      label: "Selected & disabled items",
      note: "Items expose data-selected / data-disabled states for keyboard-driven highlighting.",
      background: "plain",
      render: () => (
        <InlinePalette label="Filter items">
          <CommandInput placeholder="Filter items…" />
          <CommandList>
            <CommandEmpty>No items found.</CommandEmpty>
            <CommandGroup heading="States">
              <CommandItem value="enabled">Enabled item</CommandItem>
              <CommandItem value="disabled" disabled>
                Disabled item
              </CommandItem>
              <CommandItem value="shortcut">
                With shortcut
                <CommandShortcut>⌘K</CommandShortcut>
              </CommandItem>
            </CommandGroup>
          </CommandList>
        </InlinePalette>
      ),
    },
    {
      label: "Empty state",
      note: "Clear the unmatched query to see the available settings.",
      background: "plain",
      render: () => <EmptyPalette />,
    },
    {
      label: "Filter a list",
      note: "Type a substance name to narrow the list.",
      background: "plain",
      render: () => (
        <InlinePalette label="Filter substances">
          <CommandInput placeholder="Filter substances…" />
          <CommandList>
            <CommandEmpty>No substances found.</CommandEmpty>
            <CommandGroup heading="Substances">
              <CommandItem value="lsd">
                <Icon icon="lucide:search" />
                <span>LSD</span>
              </CommandItem>
              <CommandItem value="psilocybin">
                <Icon icon="lucide:search" />
                <span>Psilocybin</span>
              </CommandItem>
            </CommandGroup>
          </CommandList>
        </InlinePalette>
      ),
    },
    {
      label: "Modal palette",
      note: "Choose a command with the arrow keys and Enter. Escape returns focus to the opener.",
      background: "plain",
      full: true,
      render: () => <ModalPalette />,
    },
  ],
  props: [
    {
      name: "value / defaultValue",
      type: "string",
      description: "The selected item in Command. The search text lives in CommandInput.",
    },
    {
      name: "onValueChange",
      type: "(value: string) => void",
      description: "Fires when the active CommandItem changes via keyboard or pointer.",
    },
    {
      name: "value (CommandItem)",
      type: "string",
      description: "Stable identity used for fuzzy matching and selection; falls back to text content if omitted.",
    },
    { name: "disabled (CommandItem)", type: "boolean", default: "false", description: "Skips the item in keyboard navigation and dims it." },
    { name: "heading (CommandGroup)", type: "ReactNode", description: "Uppercase section label rendered above the group's items." },
    {
      name: "open / onOpenChange (CommandDialog)",
      type: "boolean / (open: boolean) => void",
      description: "Dialog open state. CommandDialog wraps Command inside the shared Dialog modal.",
    },
  ],
  whenToUse: [
    "Command palettes, quick-switchers, and ⌘K menus.",
    "Searchable / fuzzy-filtered lists where typing narrows the options.",
    "Use CommandDialog when the palette should appear as a modal overlay.",
  ],
  whenNotToUse: [
    "Simple form dropdowns: use Select instead.",
    "Static menus without search: use DropdownMenu.",
    "Free-text inputs that do not filter a fixed list: use a plain Input.",
  ],
  notes: [
    "Built on cmdk; Command provides the search context, so Input/List/Group/Item must live inside a Command.",
    "CommandDialog provides its own palette and accessible title. Place CommandInput and CommandList directly inside it.",
  ],
};
