import { isReplicationEmbedPath } from "@server/next/replicationEmbedPolicy";
import {
  THEME_LAB_BLUR_ATTRIBUTE,
  THEME_LAB_COMPILED_STORAGE_KEY,
  THEME_LAB_OVERRIDE_STYLE_ID,
  THEME_LAB_STORAGE_KEY,
  type CompiledLookOverrides,
} from "./themeLabStorageKeys";

try {
  if (
    !isReplicationEmbedPath(window.location.pathname) &&
    localStorage.getItem(THEME_LAB_STORAGE_KEY) !== null
  ) {
    const root = document.documentElement;
    const compiled = JSON.parse(
      localStorage.getItem(THEME_LAB_COMPILED_STORAGE_KEY) ?? "{}",
    ) as Record<string, CompiledLookOverrides | undefined>;
    const look = compiled[root.dataset.visualStyle ?? "fun"];
    if (look?.c) {
      const style = document.createElement("style");
      style.id = THEME_LAB_OVERRIDE_STYLE_ID;
      style.textContent = look.c;
      document.head.appendChild(style);
    }
    if (look?.b === 1) root.setAttribute(THEME_LAB_BLUR_ATTRIBUTE, "off");
  }
} catch {}
