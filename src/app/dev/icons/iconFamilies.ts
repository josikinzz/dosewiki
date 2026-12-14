export type IconFamilyId = "dose" | "site";
export type IconDrawing = { slug: string; label: string; keys: string[] };
export type IconLibraryData = { version: string; sprite: string; drawings: IconDrawing[] };

/** ESEI and DMTx drawings share the sprite but are not part of this library. */
export function iconFamilyOf(slug: string): IconFamilyId | undefined {
  return slug.startsWith("dose-") ? "dose" : slug.startsWith("site-") ? "site" : undefined;
}
