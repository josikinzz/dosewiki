/** DOM-free, so site configuration can name it without loading the appearance runtime. */
export type AppearancePolicy = {
  readonly defaultColorScheme: "light" | "dark";
  readonly showColorSchemeToggle: boolean;
  readonly defaultVisualStyle: "fun" | "pro" | "wiki";
  readonly showVisualStyleToggle: boolean;
  readonly showSurfacePicker: boolean;
  readonly showAccentPicker: boolean;
  readonly showFontToggle: boolean;
};
