"use client";

import type { ColorScheme } from "@/context/ThemeContext";
import { PanelButton, PanelTextarea } from "./panelKit";
import { schemeNames } from "./useOverrideChanges";
import styles from "./ThemeLab.module.css";

interface AdvancedDrawerProps {
  theme: ColorScheme;
  styleName: string;
  counts: Record<ColorScheme, number>;
  jsonValue: string;
  jsonDirty: boolean;
  jsonError: string | null;
  onJsonChange: (value: string) => void;
  onApply: () => void;
  onRevert: () => void;
  onResetTheme: () => void;
  onResetAll: () => void;
}

export function AdvancedDrawer({
  theme,
  styleName,
  counts,
  jsonValue,
  jsonDirty,
  jsonError,
  onJsonChange,
  onApply,
  onRevert,
  onResetTheme,
  onResetAll,
}: AdvancedDrawerProps) {
  const total = counts.dark + counts.light;
  return (
    <div className={styles.advancedDrawer} id="theme-lab-advanced">
      <h3 className="text-sm font-semibold">Import token overrides</h3>
      <p className="text-xs">
        Each included scheme replaces its saved overrides for {styleName}. Omitted schemes stay
        unchanged. Copy always uses saved overrides, excluding this draft and your Surface, Accent, font
        and scheme preferences.
      </p>
      <label className="type-meta-label" htmlFor="theme-lab-import">
        JSON{jsonDirty ? " · unapplied draft" : ""}
      </label>
      <PanelTextarea
        id="theme-lab-import"
        className="min-h-36 whitespace-pre"
        aria-invalid={!!jsonError}
        aria-describedby={jsonError ? "theme-lab-import-error" : undefined}
        value={jsonValue}
        onChange={(event) => onJsonChange(event.target.value)}
      />
      {jsonError && (
        <p role="alert" id="theme-lab-import-error" className={styles.importError}>
          {jsonError}
        </p>
      )}
      <div className={styles.jsonActions}>
        <PanelButton disabled={!jsonDirty} onClick={onApply}>
          Apply JSON
        </PanelButton>
        <PanelButton variant="outline" disabled={!jsonDirty} onClick={onRevert}>
          Discard draft
        </PanelButton>
      </div>
      <div className={styles.dangerZone}>
        <h3 className="mb-2 text-sm font-semibold">Reset {styleName} overrides</h3>
        <div className={styles.dangerActions}>
          <PanelButton variant="ghostDestructive" disabled={!counts[theme]} onClick={onResetTheme}>
            Reset {styleName} {schemeNames[theme]} ({counts[theme]})
          </PanelButton>
          <PanelButton variant="ghostDestructive" disabled={!total} onClick={onResetAll}>
            Reset {styleName} Dark and Light ({total})
          </PanelButton>
        </div>
      </div>
    </div>
  );
}
