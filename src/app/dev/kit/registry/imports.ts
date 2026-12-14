import type { KitTier, StoryDef } from "./types";

// A story can cover several source files. Its tier barrel exports them all.
const modules: Record<KitTier, string> = {
  primitive: "@/components/ui",
  common: "@/components/common",
  layout: "@/components/layout",
  editor: "@/features/dev/components",
};

export function exactExport(story: StoryDef, term: string) {
  return term ? story.exports.find((name) => name.toLowerCase() === term) : undefined;
}

export function storyImport(story: StoryDef, term: string) {
  const name = exactExport(story, term);
  return name
    ? { label: name, code: `import { ${name} } from "${modules[story.tier]}";` }
    : { label: story.name, code: story.importLine };
}
