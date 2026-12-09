"use client";

import { createContext, useContext, type ReactNode } from "react";
import { getIconEntry } from "./iconRegistry";

const SPRITE_ICON_NAMES: readonly string[] = [
  "lucide:ellipsis",
  "lucide:chevron-down",
  "lucide:arrow-up",
  "lucide:key",
  "lucide:tag",
  "material-symbols:track-changes-rounded",
  "lucide:grip-vertical",
  "material-symbols:person-play-outline-rounded",
  "lucide:ambulance",
  "lucide:shield-check",
  "lucide:pipette",
  "lucide:book-open",
  "bi:check2-square",
  "lucide:message-square-plus",
  "mingcute:settings-6-line",
  "lucide:scale",
  "lucide:chart-no-axes-combined",
  "cuida:warning-outline",
  "lucide:file-text",
  "lucide:list-ordered",
  "lucide:blend",
  "lucide:trending-up",
  "lucide:external-link",
  "lucide:shield-alert",
  "lucide:book-open-text",
  "lucide:flask-conical",
];

type SpriteSymbol = {
  id: string;
  body: string;
  viewBox: string;
};

const SPRITE_SYMBOLS_BY_NAME = new Map<string, SpriteSymbol>();
for (const name of SPRITE_ICON_NAMES) {
  const entry = getIconEntry(name);
  if (entry) {
    SPRITE_SYMBOLS_BY_NAME.set(name, {
      id: `dw-icon-${name.replace(":", "--")}`,
      body: entry.body,
      viewBox: entry.viewBox,
    });
  }
}

const SPRITE_SYMBOLS = [...SPRITE_SYMBOLS_BY_NAME.values()];

export function getSpriteReference(
  icon: string,
): { id: string; viewBox: string } | null {
  return SPRITE_SYMBOLS_BY_NAME.get(icon) ?? null;
}

const IconSpriteContext = createContext(false);

export function useIconSpriteAvailable(): boolean {
  return useContext(IconSpriteContext);
}

function IconSpriteDefinitions() {
  if (SPRITE_SYMBOLS.length === 0) return null;
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      focusable="false"
      width="0"
      height="0"
      style={{ position: "absolute", width: 0, height: 0, overflow: "hidden" }}
      data-icon-sprite=""
    >
      {SPRITE_SYMBOLS.map((symbol) => (
        <symbol
          key={symbol.id}
          id={symbol.id}
          viewBox={symbol.viewBox}
          dangerouslySetInnerHTML={{ __html: symbol.body }}
        />
      ))}
    </svg>
  );
}

export function IconSpriteScope({ children }: { children: ReactNode }) {
  return (
    <IconSpriteContext.Provider value={true}>
      <IconSpriteDefinitions />
      {children}
    </IconSpriteContext.Provider>
  );
}
