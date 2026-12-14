"use client";

import sprite from "./iconCoreSprite.generated.json";

const HIDDEN = { position: "absolute", width: 0, height: 0, overflow: "hidden" } as const;

/**
 * The chrome's icons, inlined once per document so they paint with the HTML.
 * A client component keeps the markup in a cached chunk instead of every RSC payload.
 */
export function CoreIconSprite() {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      focusable="false"
      width={0}
      height={0}
      style={HIDDEN}
      dangerouslySetInnerHTML={{ __html: sprite.markup }}
    />
  );
}
