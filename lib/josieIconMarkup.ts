import { readFileSync } from "node:fs";
import { join } from "node:path";
import { iconSlug } from "../src/utils/josieIcons";

const sprite = readFileSync(join(process.cwd(), "public/icons/josie.svg"), "utf8");
const bodies = new Map<string, string>();
for (const [, slug, body] of sprite.matchAll(/<symbol id="([^"]+)" viewBox="0 0 24 24">(.+?)<\/symbol>/g)) {
  bodies.set(slug, body);
}

export function iconBody(name: string): string {
  const slug = iconSlug(name);
  const body = slug && bodies.get(slug);
  if (!body) throw new Error(`Missing Josie icon: ${name}`);
  return body;
}
