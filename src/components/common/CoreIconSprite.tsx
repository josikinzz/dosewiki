"use client";

import { useEffect, useState } from "react";
import { isHomePathname } from "@/utils/routing";
import { useChromePathname } from "@/utils/chromePathname";
import sprite from "./iconCoreSprite.generated.json";

const HIDDEN = { position: "absolute", width: 0, height: 0, overflow: "hidden" } as const;
const CORE_USE = 'use[href^="#dw-icon-"]';

function SymbolSprite({ markup }: { markup: string }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      focusable="false"
      width={0}
      height={0}
      style={HIDDEN}
      dangerouslySetInnerHTML={{ __html: markup }}
    />
  );
}

function hasUnresolvedUse(root: ParentNode): boolean {
  const uses = root instanceof Element && root.matches(CORE_USE) ? [root] : [];
  for (const use of [...uses, ...root.querySelectorAll(CORE_USE)]) {
    if (!document.getElementById(use.getAttribute("href")!.slice(1))) return true;
  }
  return false;
}

/** Mounts the rest of the core sprite if Home ever renders an icon outside the chrome set. */
function useRestNeeded(lean: boolean): boolean {
  const [needed, setNeeded] = useState(false);
  useEffect(() => {
    if (!lean || needed) return;
    if (hasUnresolvedUse(document)) {
      setNeeded(true);
      return;
    }
    const observer = new MutationObserver((records) => {
      for (const record of records) {
        for (const node of record.addedNodes) {
          if (node instanceof Element && hasUnresolvedUse(node)) {
            observer.disconnect();
            setNeeded(true);
            return;
          }
        }
      }
    });
    observer.observe(document.body, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, [lean, needed]);
  return needed;
}

/**
 * Core icons, inlined so they paint with the HTML. Home inlines only the
 * header, footer, menu, search and appearance symbols; every other route also
 * mounts the rest of the core set. A client component keeps the markup in a
 * cached chunk instead of every RSC payload.
 */
export function CoreIconSprite({ complete = false }: { complete?: boolean }) {
  const pathname = useChromePathname();
  const lean = !complete && isHomePathname(pathname);
  const restNeeded = useRestNeeded(lean);
  return (
    <>
      <SymbolSprite markup={sprite.chrome} />
      {!lean || restNeeded ? <SymbolSprite markup={sprite.rest} /> : null}
    </>
  );
}
