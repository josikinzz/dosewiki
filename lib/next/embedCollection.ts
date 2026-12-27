import "server-only";

import {
  getEffectShowcaseWorksBatch,
  getSubstanceShowcaseWorks,
} from "@server/replications/showcaseCollections";
import { buildEmbedCollection } from "@/features/replications/embed/embedModel";
import type { EmbedSelection } from "@/features/replications/embed/embedModel";

export async function getEmbedCollection(selection: EmbedSelection, sourcePath: string) {
  const groups: Parameters<typeof buildEmbedCollection>[1] = [];
  if (selection.kind === "effect") {
    groups.push(...await getEffectShowcaseWorksBatch(selection.slugs));
  } else {
    for (let offset = 0; offset < selection.slugs.length; offset += 2) {
      const resolved = await Promise.all(selection.slugs.slice(offset, offset + 2).map(async (slug) => {
        const result = await getSubstanceShowcaseWorks(slug);
        if (!result) throw new Error("Unknown substance collection");
        return { slug, label: result.collectionLabel, works: result.works };
      }));
      groups.push(...resolved);
    }
  }
  if (groups.length === 0) throw new Error("No requested collection resolved");
  return buildEmbedCollection(selection, groups, sourcePath);
}
