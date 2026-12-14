import { useState } from "react";
import { getThemeLabTheme, setActiveEdits, type ThemeLabThemeState } from "./themeLabStore";
import { activeEdits } from "./themeLabTheme";
import type { PaletteOverrides } from "./themeLabStorage";

export type OverrideConfirmation = {
  title: string;
  description: string;
  confirmLabel: string;
  destructive: boolean;
  onConfirm: () => void;
};

const schemes = ["dark", "light"] as const;
export const schemeNames = { dark: "Dark", light: "Light" };
export const styleNames: Record<string, string> = { fun: "Vivid", pro: "Clinical", wiki: "Wiki" };

export function useOverrideChanges(state: ThemeLabThemeState, refreshEditor: () => void) {
  const [request, setRequest] = useState<OverrideConfirmation | null>(null);
  const [snapshot, setSnapshot] = useState<{
    style: string;
    before: PaletteOverrides;
    after: ThemeLabThemeState["editsByLook"];
    label: string;
  } | null>(null);
  const [error, setError] = useState("");
  const style = state.look.visualStyle;
  const saved = state.editsByLook[style];

  function change(next: PaletteOverrides, action: "Reset" | "Import" | "Replace", onApply?: () => void) {
    const before = activeEdits(state);
    const counts = schemes.map((scheme) => {
      const ids = new Set([...Object.keys(before[scheme]), ...Object.keys(next[scheme])]);
      return [...ids].filter((id) => before[scheme][id] !== next[scheme][id]).length;
    });
    const count = counts[0] + counts[1];
    if (!count) {
      onApply?.();
      return;
    }
    const scope = schemes
      .flatMap((scheme, i) => (counts[i] ? [`${schemeNames[scheme]} ${counts[i]}`] : []))
      .join(" · ");
    const label = `${styleNames[style]} · ${scope}`;
    function apply() {
      const current = getThemeLabTheme();
      if (current.look.visualStyle !== style || current.editsByLook[style] !== saved) {
        setError("The palette changed while you were reviewing it. Check the counts and try again.");
        return;
      }
      setError("");
      setActiveEdits(next);
      setSnapshot({ style, before, after: getThemeLabTheme().editsByLook, label });
      refreshEditor();
      onApply?.();
    }
    if (count === 1 && action !== "Import") {
      apply();
      return;
    }
    setRequest({
      title: `${action} ${count} token override${count === 1 ? "" : "s"}?`,
      description: `${label}. ${
        action === "Import"
          ? "The imported schemes replace their saved overrides. Missing tokens in those schemes return to defaults."
          : "Only these overrides will change."
      } You can undo this before your next edit.`,
      destructive: true,
      confirmLabel: action === "Import" ? "Apply import" : `${action} overrides`,
      onConfirm: apply,
    });
  }

  const undo =
    snapshot && snapshot.style === style && snapshot.after === state.editsByLook
      ? {
          label: snapshot.label,
          restore() {
            const current = getThemeLabTheme();
            if (current.look.visualStyle !== style || current.editsByLook !== snapshot.after)
              return;
            setActiveEdits(snapshot.before);
            setSnapshot(null);
            refreshEditor();
          },
        }
      : null;

  return { change, undo, request, close: () => setRequest(null), error };
}
