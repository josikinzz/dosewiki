import { SITE_FLAVOR_CONFIG } from "@/config/siteFlavor";
import { LEGACY_ACCENT_TO_HUE } from "./accents";
import type { AppearancePolicy } from "./appearancePolicy";
import { BASE_SURFACE_ID, LEGACY_SURFACE_TO_HUE } from "./surfaces";
import {
  ACCENT_HUE_PROPERTY,
  ACCENT_LEVEL_PROPERTY,
  CHROMA_DEFAULT_VALUE,
  CHROMA_STYLESHEET_ID_PREFIX,
  CHROMA_STYLESHEET_VERSION,
  CHROMA_SUPPORT_PROBE,
  DEFAULT_APPEARANCE_COLORS,
  SURFACE_HUE_PROPERTY,
  SURFACE_LEVEL_PROPERTY,
} from "./appearanceChroma";
import {
  LIGHT_MODE_STYLESHEET_ANCHOR,
  LIGHT_MODE_STYLESHEET_HREF,
  LIGHT_MODE_STYLESHEET_LINK_ID,
  LIGHT_MODE_STYLESHEET_REQUIRED,
  VISUAL_STYLE_STYLESHEETS,
} from "./appearanceSheets";
import {
  READER_LEADING_ATTRIBUTE,
  READER_LEADING_PROPERTY,
  READER_LEADING_RANGE,
  READER_TRACKING_PROPERTY,
  READER_TRACKING_RANGE,
  TEXT_SIZE_PROPERTY,
  TEXT_SIZE_RANGE,
} from "./appearanceTypography";
import {
  THEME_EXPERIMENT_EXISTING_MARKER,
  THEME_EXPERIMENT_STORAGE_KEY,
  THEME_EXPERIMENT_VARIANTS,
} from "./themeExperiment";
import tokenInterface from "./theme-token-interface.json";

const THEME_TOKEN_INTERFACE = tokenInterface;

export type ColorScheme = "light" | "dark";

export type ColorSchemePreference = ColorScheme | "system";

export type VisualStyle = "fun" | "pro" | "wiki";

export type FontPreference =
  | "standard"
  | "lexend"
  | "inter"
  | "blinker"
  | "titillium"
  | "serif"
  | "system";

const PAINTED_FONT_PREFERENCES: readonly Exclude<FontPreference, "standard">[] = [
  "lexend",
  "inter",
  "blinker",
  "titillium",
  "serif",
  "system",
];

export const LEGACY_FONT_PREFERENCES: Readonly<Record<string, FontPreference>> = {
  dyslexic: "lexend",
};

export { LEGACY_ACCENT_TO_HUE } from "./accents";
export { LEGACY_SURFACE_TO_HUE } from "./surfaces";

export type Appearance = {
  readonly colorScheme: ColorScheme;
  readonly visualStyle: VisualStyle;
};

export const SUPPORTED_COLOR_SCHEMES =
  THEME_TOKEN_INTERFACE.supportedColorSchemes as readonly ColorScheme[];
export const SUPPORTED_VISUAL_STYLES =
  THEME_TOKEN_INTERFACE.supportedVisualStyles as readonly VisualStyle[];

export const DEFAULT_COLOR_SCHEME = THEME_TOKEN_INTERFACE.defaultColorScheme as ColorScheme;
export const DEFAULT_VISUAL_STYLE = THEME_TOKEN_INTERFACE.defaultVisualStyle as VisualStyle;

export const COLOR_SCHEME_STORAGE_KEY = THEME_TOKEN_INTERFACE.colorSchemeStorageKey;
export const VISUAL_STYLE_STORAGE_KEY = THEME_TOKEN_INTERFACE.visualStyleStorageKey;
export const LEGACY_WIKI_SKIN_STORAGE_KEY = THEME_TOKEN_INTERFACE.legacyWikiSkinStorageKey;
export const FONT_STORAGE_KEY = THEME_TOKEN_INTERFACE.fontStorageKey;
export const TEXT_SIZE_STORAGE_KEY = THEME_TOKEN_INTERFACE.textSizeStorageKey;
export const LETTER_SPACING_STORAGE_KEY = THEME_TOKEN_INTERFACE.letterSpacingStorageKey;
export const LINE_HEIGHT_STORAGE_KEY = THEME_TOKEN_INTERFACE.lineHeightStorageKey;
export const ACCENT_STORAGE_KEY = THEME_TOKEN_INTERFACE.accentStorageKey;
export const SURFACE_STORAGE_KEY = THEME_TOKEN_INTERFACE.surfaceStorageKey;
export const SURFACE_CHROMA_STORAGE_KEY = THEME_TOKEN_INTERFACE.surfaceChromaStorageKey;
export const ACCENT_CHROMA_STORAGE_KEY = THEME_TOKEN_INTERFACE.accentChromaStorageKey;
export const SURFACE_HUE_STORAGE_KEY = THEME_TOKEN_INTERFACE.surfaceHueStorageKey;
export const ACCENT_HUE_STORAGE_KEY = THEME_TOKEN_INTERFACE.accentHueStorageKey;
export const THEME_META_ID = THEME_TOKEN_INTERFACE.metaId;

export {
  isThemeExperimentVariant,
  readThemeExperimentAssignment,
  THEME_EXPERIMENT_EXISTING_MARKER,
  THEME_EXPERIMENT_ID,
  THEME_EXPERIMENT_STORAGE_KEY,
  THEME_EXPERIMENT_VARIANTS,
  type ThemeExperimentAssignment,
} from "./themeExperiment";

export const APPEARANCE_META_COLORS = THEME_TOKEN_INTERFACE.metaColors as Readonly<
  Record<VisualStyle, Readonly<Record<ColorScheme, string>>>
>;


export function isColorScheme(value: string | null | undefined): value is ColorScheme {
  return SUPPORTED_COLOR_SCHEMES.includes(value as ColorScheme);
}

export function isColorSchemePreference(
  value: string | null | undefined,
): value is ColorSchemePreference {
  return value === "system" || isColorScheme(value);
}


export function isFontPreference(value: string | null | undefined): value is FontPreference {
  return (
    value === "standard" ||
    PAINTED_FONT_PREFERENCES.includes(value as Exclude<FontPreference, "standard">)
  );
}

export type { AppearancePolicy } from "./appearancePolicy";

export function getAppearanceMetaColor({
  colorScheme,
  visualStyle,
}: Pick<Appearance, "colorScheme" | "visualStyle">): string {
  return APPEARANCE_META_COLORS[visualStyle][colorScheme];
}

export function getInitialAppearance(policy: AppearancePolicy = SITE_FLAVOR_CONFIG): Appearance {
  return {
    colorScheme: policy.defaultColorScheme,
    visualStyle: policy.defaultVisualStyle,
  };
}

function buildAxisResolution({
  variable,
  fallback,
  locked,
  storageKey,
  validitySet,
  resolveSystem = false,
  randomizeVisualStyle = false,
}: {
  variable: string;
  fallback: string;
  locked: boolean;
  storageKey: string;
  validitySet: string;
  resolveSystem?: boolean;
  randomizeVisualStyle?: boolean;
}): string {
  if (locked) {
    return `  const ${variable} = ${JSON.stringify(fallback)};`;
  }

  if (resolveSystem) {
    const storedVar = `${variable}Stored`;
    return `  let ${variable} = ${JSON.stringify(fallback)};
  let ${storedVar} = null;
  try {
    if (window.location.pathname === "/embed/replications") {
      ${storedVar} = new URLSearchParams(window.location.search).get("theme");
    } else {
      ${storedVar} = window.localStorage.getItem(${JSON.stringify(storageKey)});
    }
  } catch {}
  if (Object.prototype.hasOwnProperty.call(${validitySet}, ${storedVar})) {
    ${variable} = ${storedVar};
  } else {
    try {
      if (window.matchMedia("(prefers-color-scheme: light)").matches) {
        ${variable} = "light";
      } else if (window.matchMedia("(prefers-color-scheme: dark)").matches) {
        ${variable} = "dark";
      }
    } catch {}
  }`;
  }

  if (randomizeVisualStyle) {
    return `  let ${variable} = ${JSON.stringify(fallback)};
  try {
    const stored = window.localStorage.getItem(${JSON.stringify(storageKey)});
    if (Object.prototype.hasOwnProperty.call(${validitySet}, stored)) {
      ${variable} = stored;
      if (!window.localStorage.getItem(${JSON.stringify(THEME_EXPERIMENT_STORAGE_KEY)})) {
        window.localStorage.setItem(${JSON.stringify(THEME_EXPERIMENT_STORAGE_KEY)}, ${JSON.stringify(THEME_EXPERIMENT_EXISTING_MARKER)});
      }
    } else {
      const p = window.location.pathname;
      if (p !== "/embed/replications" && !p.startsWith("/dev") && !(typeof navigator !== "undefined" && navigator.webdriver)) {
        const POOL = ${JSON.stringify(THEME_EXPERIMENT_VARIANTS)};
        const exp = window.localStorage.getItem(${JSON.stringify(THEME_EXPERIMENT_STORAGE_KEY)});
        const hadExp = POOL.indexOf(exp) !== -1;
        const picked = hadExp ? exp : POOL[Math.floor(Math.random() * POOL.length)];
        if (!hadExp) window.localStorage.setItem(${JSON.stringify(THEME_EXPERIMENT_STORAGE_KEY)}, picked);
        try {
          window.localStorage.setItem(${JSON.stringify(storageKey)}, picked);
          ${variable} = picked;
        } catch {
          if (!hadExp) {
            try {
              window.localStorage.removeItem(${JSON.stringify(THEME_EXPERIMENT_STORAGE_KEY)});
            } catch {}
          }
        }
      }
    }
  } catch {}`;
  }

  return `  let ${variable} = ${JSON.stringify(fallback)};
  try {
    const stored = window.localStorage.getItem(${JSON.stringify(storageKey)});
    if (Object.prototype.hasOwnProperty.call(${validitySet}, stored)) {
      ${variable} = stored;
    }
  } catch {}`;
}

export function buildThemeBootstrapScript(policy: AppearancePolicy = SITE_FLAVOR_CONFIG): string {
  const wikiSkinMigration = policy.showVisualStyleToggle
    ? `  try {
    if (window.localStorage.getItem(${JSON.stringify(LEGACY_WIKI_SKIN_STORAGE_KEY)}) === "wiki") {
      window.localStorage.setItem(${JSON.stringify(VISUAL_STYLE_STORAGE_KEY)}, "wiki");
    }
    window.localStorage.removeItem(${JSON.stringify(LEGACY_WIKI_SKIN_STORAGE_KEY)});
  } catch {}
`
    : "";
  const visualStyle = buildAxisResolution({
    variable: "style",
    fallback: policy.defaultVisualStyle,
    locked: !policy.showVisualStyleToggle,
    storageKey: VISUAL_STYLE_STORAGE_KEY,
    validitySet: "COLORS",
    randomizeVisualStyle: policy.showVisualStyleToggle,
  });
  const colorScheme = buildAxisResolution({
    variable: "scheme",
    fallback: policy.defaultColorScheme,
    locked: !policy.showColorSchemeToggle,
    storageKey: COLOR_SCHEME_STORAGE_KEY,
    validitySet: "COLORS[style]",
    resolveSystem: true,
  });
  const accentLocked = !policy.showAccentPicker;
  const surfaceLocked = !policy.showSurfacePicker;
  const surface = surfaceLocked ? `\n  const surface = ${JSON.stringify(BASE_SURFACE_ID)};` : "";
  const colorDefaults =
    surfaceLocked && accentLocked
      ? ""
      : `\n  const DEFAULTS = ${JSON.stringify(DEFAULT_APPEARANCE_COLORS)};`;
  const chromaRead = ({
    levelVariable,
    hueVariable,
    defaultLevel,
    defaultHue,
    levelKey,
    hueKey,
    legacyKey,
    legacyHues,
  }: {
    levelVariable: string;
    hueVariable: string;
    defaultLevel: string;
    defaultHue: string;
    levelKey: string;
    hueKey: string;
    legacyKey: string;
    legacyHues: Readonly<Record<string, { readonly hue: number; readonly chroma?: 0 }>>;
  }) => {
    const legacy = JSON.stringify(
      Object.fromEntries(
        Object.entries(legacyHues).filter(([, mapped]) => mapped.hue !== 0 || mapped.chroma === 0),
      ),
    );
    return `  let ${levelVariable} = ${defaultLevel};
  let ${hueVariable} = ${defaultHue};
  try {
    const raw = window.localStorage.getItem(${JSON.stringify(levelKey)} + "-" + style);
    const level = raw ? +raw : NaN;
    if (level >= 0 && level <= 1) ${levelVariable} = level;
  } catch {}
  try {
    const raw = window.localStorage.getItem(${JSON.stringify(hueKey)} + "-" + style);
    if (raw && /^\\d+$/.test(raw) && +raw <= 359) {
      ${hueVariable} = +raw;
    }
  } catch {}
  try {
    // The Fun look inherits the pre-look-global keys exactly once: those keys were
    // written before per-look storage existed, and Fun is the look the reader was
    // almost certainly wearing. Clinical starts fresh; the looks are independent
    // from this build on, while light and dark share a look's coordinates. The
    // provider removes the global keys on hydration, so this fallback answers for
    // one page load only.
    if (style === "fun") {
      const raw = window.localStorage.getItem(${JSON.stringify(levelKey)});
      const level = raw ? +raw : NaN;
      if (level >= 0 && level <= 1) ${levelVariable} = level;
    }
  } catch {}
  try {
    if (style === "fun") {
      const raw = window.localStorage.getItem(${JSON.stringify(hueKey)});
      if (raw && /^\\d+$/.test(raw) && +raw <= 359) {
        ${hueVariable} = +raw;
      } else {
        const LEGACY = ${legacy};
        const stored = window.localStorage.getItem(${JSON.stringify(legacyKey)});
        if (Object.prototype.hasOwnProperty.call(LEGACY, stored)) {
          ${hueVariable} = LEGACY[stored].hue;
          if (LEGACY[stored].chroma === 0) ${levelVariable} = 0;
        }
      }
    }
  } catch {}`;
  };
  const chromaResolution = [
    surfaceLocked
      ? ""
      : `\n${chromaRead({
          levelVariable: "chromaSurface",
          hueVariable: "hueSurface",
          defaultLevel: "DEFAULTS[style][scheme].surfaceLevel",
          defaultHue: "DEFAULTS[style][scheme].surfaceHue",
          levelKey: SURFACE_CHROMA_STORAGE_KEY,
          hueKey: SURFACE_HUE_STORAGE_KEY,
          legacyKey: SURFACE_STORAGE_KEY,
          legacyHues: LEGACY_SURFACE_TO_HUE,
        })}`,
    accentLocked
      ? ""
      : `\n${chromaRead({
          levelVariable: "chromaAccent",
          hueVariable: "hueAccent",
          defaultLevel: "DEFAULTS[style][scheme].accentLevel",
          defaultHue: "DEFAULTS[style][scheme].accentHue",
          levelKey: ACCENT_CHROMA_STORAGE_KEY,
          hueKey: ACCENT_HUE_STORAGE_KEY,
          legacyKey: ACCENT_STORAGE_KEY,
          legacyHues: LEGACY_ACCENT_TO_HUE,
        })}`,
  ].join("");
  const lightSheetNeeded =
    LIGHT_MODE_STYLESHEET_REQUIRED && policy.showColorSchemeToggle && policy.defaultColorScheme !== "light";
  const styleSheetsNeeded = policy.showVisualStyleToggle
    ? SUPPORTED_VISUAL_STYLES.filter(
        (style) => style !== policy.defaultVisualStyle && VISUAL_STYLE_STYLESHEETS[style] !== null,
      )
    : [];
  const chromaUnlocked = !(surfaceLocked && accentLocked);
  const addSheet =
    !lightSheetNeeded && styleSheetsNeeded.length === 0 && !chromaUnlocked
      ? ""
      : `\n\n  const addSheet = (id, href, anchor, blocksFirstPaint) => {
    try {
      if (document.getElementById(id)) return;
      const link = document.createElement("link");
      link.id = id;
      link.rel = "stylesheet";
      if (blocksFirstPaint) link.setAttribute("blocking", "render");
      link.onerror = () => {
        if (link.parentNode) link.remove();
      };
      link.href = href;
      const before = anchor ? document.querySelector(anchor) : null;
      document.head.insertBefore(link, before && before.parentNode === document.head ? before : null);
    } catch {}
  };`;
  const sheetWrite = `${addSheet}${
          lightSheetNeeded
            ? `
  if (scheme === "light") addSheet(${JSON.stringify(LIGHT_MODE_STYLESHEET_LINK_ID)}, ${JSON.stringify(LIGHT_MODE_STYLESHEET_HREF)}, ${JSON.stringify(LIGHT_MODE_STYLESHEET_ANCHOR)}, true);`
            : ""
        }${styleSheetsNeeded
          .map((style) => {
            const sheet = VISUAL_STYLE_STYLESHEETS[style];
            return sheet
              ? `
  if (style === ${JSON.stringify(style)}) addSheet(${JSON.stringify(sheet.id)}, ${JSON.stringify(sheet.href)}, ${JSON.stringify(sheet.anchor)}${sheet.blocksFirstPaint ? ", true" : ""});`
              : "";
          })
          .join("")}`;
  const chromaWrite =
    surfaceLocked && accentLocked
      ? ""
      : `\n\n  if (typeof CSS !== "undefined" && CSS.supports("color", ${JSON.stringify(CHROMA_SUPPORT_PROBE)})) {${
      surfaceLocked || accentLocked
        ? `
    const baked = false;`
        : `
    const FUN_DARK = DEFAULTS.fun.dark;
    // Fun dark at its defaults is painted by the generated defaults block; no sheet.
    const baked = style === "fun" && scheme === "dark" &&
      chromaSurface === FUN_DARK.surfaceLevel && hueSurface === FUN_DARK.surfaceHue &&
      chromaAccent === FUN_DARK.accentLevel && hueAccent === FUN_DARK.accentHue;`
    }
    root.dataset.chroma = baked ? ${JSON.stringify(CHROMA_DEFAULT_VALUE)} : "";${
      surfaceLocked
        ? ""
        : `
    root.style.setProperty(${JSON.stringify(SURFACE_LEVEL_PROPERTY)}, "" + chromaSurface);
    root.style.setProperty(${JSON.stringify(SURFACE_HUE_PROPERTY)}, "" + hueSurface);`
    }${
      accentLocked
        ? ""
        : `
    root.style.setProperty(${JSON.stringify(ACCENT_LEVEL_PROPERTY)}, "" + chromaAccent);
    root.style.setProperty(${JSON.stringify(ACCENT_HUE_PROPERTY)}, "" + hueAccent);`
    }
    // Any look the generated defaults block does not paint blocks first paint on its sheet.
    const chromaId = ${JSON.stringify(CHROMA_STYLESHEET_ID_PREFIX)} + style + "-" + scheme;
    if (!baked) addSheet(chromaId, "/" + chromaId + ".css?v=${CHROMA_STYLESHEET_VERSION}", "", true);
  }`;
  const fontWrite = !policy.showFontToggle
    ? ""
    : `\n\n  const FACES = ${JSON.stringify(
        Object.fromEntries(PAINTED_FONT_PREFERENCES.map((face) => [face, true])),
      )};
  const LEGACY = ${JSON.stringify(LEGACY_FONT_PREFERENCES)};
  try {
    const raw = window.localStorage.getItem(${JSON.stringify(FONT_STORAGE_KEY)});
    const stored = Object.prototype.hasOwnProperty.call(LEGACY, raw) ? LEGACY[raw] : raw;
    if (Object.prototype.hasOwnProperty.call(FACES, stored)) {
      root.dataset.font = stored;
    }
  } catch {}
  ${[
    {
      key: TEXT_SIZE_STORAGE_KEY,
      property: TEXT_SIZE_PROPERTY,
      unit: "",
      min: TEXT_SIZE_RANGE[0],
      max: TEXT_SIZE_RANGE[1],
    },
    {
      key: LETTER_SPACING_STORAGE_KEY,
      property: READER_TRACKING_PROPERTY,
      unit: "em",
      min: READER_TRACKING_RANGE[0],
      max: READER_TRACKING_RANGE[1],
    },
    {
      key: LINE_HEIGHT_STORAGE_KEY,
      property: READER_LEADING_PROPERTY,
      unit: "",
      min: READER_LEADING_RANGE[0],
      max: READER_LEADING_RANGE[1],
      attribute: READER_LEADING_ATTRIBUTE,
    },
  ]
    .map(({ key, property, unit, min, max, attribute }) => {
      const write = property
        ? `root.style.setProperty(${JSON.stringify(property)}, v + ${JSON.stringify(unit)});`
        : 'root.style.fontSize = v + "px";';
      return `try {
    const raw = window.localStorage.getItem(${JSON.stringify(key)});
    const v = raw ? +raw : NaN;
    if (v >= ${min} && v <= ${max}) {
      ${attribute ? `root.setAttribute(${JSON.stringify(attribute)}, "");` : ""}
      ${write}
    }
  } catch {}`;
    })
    .join("\n  ")}`;

  return `(() => {
  const COLORS = ${JSON.stringify(APPEARANCE_META_COLORS)};
${wikiSkinMigration}${visualStyle}
${colorScheme}${colorDefaults}${surface}${chromaResolution}

  const root = document.documentElement;
  root.dataset.visualStyle = style;
  root.dataset.theme = scheme;
  root.style.colorScheme = scheme;

  delete root.dataset.surface;

  delete root.dataset.accent;${fontWrite}${sheetWrite}${chromaWrite}

  try {
    const meta = document.getElementById(${JSON.stringify(THEME_META_ID)});
    if (meta) {
      meta.setAttribute("content", COLORS[style][scheme]);
    }
  } catch {}
})();`;
}
