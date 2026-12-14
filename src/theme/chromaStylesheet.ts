import type { ColorScheme, VisualStyle } from "@/theme";
import { CHROME_DARK_CLASS } from "@/theme/chromeDark";
import { BASE_ACCENT_ID, BASE_ACCENT_PRO_SEEDS, BASE_ACCENT_SWATCH } from "./accents";
import {
  ACCENT_HUE_PROPERTY,
  ACCENT_LEVEL_PROPERTY,
  CHROMA_ATTRIBUTE,
  CHROMA_DEFAULT_VALUE,
  CHROMA_SUPPORT_PROBE,
  DEFAULT_APPEARANCE_COLORS,
  SURFACE_HUE_PROPERTY,
  SURFACE_LEVEL_PROPERTY,
} from "./appearanceChroma";
import { BASE_SURFACE_ID, BASE_SURFACE_PRO_SEEDS, BASE_SURFACE_TINT } from "./surfaces";
import {
  ACHROMATIC_CHROMA,
  authoredLevel,
  isChromaticLiteral,
  parseOklchLiteral,
  proAccentRepresentativeSeed,
} from "./chromaMath";
import {
  WIKI_ACCENT_SEEDS,
  WIKI_SURFACE_SEEDS,
  WIKI_SURFACE_TINT_CHROMA,
  wikiSeedProperty,
  wikiTokenProperty,
} from "./wikiPalette";
import accentFunTokens from "./accentFunTokens.generated.json";
import surfaceFunTokens from "./surfaceFunTokens.generated.json";

const SURFACE_GAIN_PROPERTY = "--dw-surface-gain";
const ACCENT_GAIN_PROPERTY = "--dw-accent-gain";
const ACCENT_COSINE_PROPERTY = "--dw-accent-cos";
const ACCENT_SINE_PROPERTY = "--dw-accent-sin";

export type ChromaSheetKey = `${VisualStyle}-${ColorScheme}`;

export function chromaStylesheetPath(key: ChromaSheetKey): string {
  return `public/appearance-chroma-${key}.css`;
}

const NOT_PRO = ':where(:not([data-visual-style="pro"])):where(:not([data-visual-style="wiki"]))';

type SchemeTokens = Record<string, string>;
type ColourwayTokens = { dark: SchemeTokens; light: SchemeTokens };

type ChromaArithmetic = {
  readonly chroma: (expression: string) => string;
  readonly shift: string;
  readonly wrapsAchromatic: boolean;
};

export function wrapChromaValue(
  value: string,
  gainProperty: string,
  hueProperty: string,
): { text: string; wrapped: number } {
  const gain = `var(${gainProperty})`;
  return rewriteChromaValue(value, {
    chroma: (expression) => `calc(${expression} * ${gain})`,
    shift: `var(${hueProperty}, 0)`,
    wrapsAchromatic: false,
  });
}

export function wrapAdditiveChromaValue(
  value: string,
  deltaExpression: string,
  hueProperty: string,
): { text: string; wrapped: number } {
  return rewriteChromaValue(value, {
    chroma: (expression) => `calc(${expression} + ${deltaExpression})`,
    shift: `var(${hueProperty}, 0)`,
    wrapsAchromatic: true,
  });
}

function rewriteChromaValue(
  value: string,
  arithmetic: ChromaArithmetic,
): { text: string; wrapped: number } {
  if (!/#|rgba?\(|oklch\(|hsla?\(/.test(value)) return { text: value, wrapped: 0 };
  const { shift } = arithmetic;
  let out = "";
  let index = 0;
  let wrapped = 0;

  while (index < value.length) {
    const rest = value.slice(index);

    const hex = /^#[0-9a-fA-F]{3,8}\b/.exec(rest);
    if (hex) {
      if (arithmetic.wrapsAchromatic || isChromaticLiteral(hex[0])) {
        out += `oklch(from ${hex[0]} l ${arithmetic.chroma("c")} calc(h + ${shift}))`;
        wrapped += 1;
      } else {
        out += hex[0];
      }
      index += hex[0].length;
      continue;
    }

    const fn = /^(rgba?|oklch|hsla?)\(/.exec(rest);
    if (!fn) {
      out += value[index];
      index += 1;
      continue;
    }

    const close = matchingParen(value, index + fn[0].length - 1);
    const whole = value.slice(index, close + 1);
    const inner = value.slice(index + fn[0].length, close);
    index = close + 1;

    if (fn[1] === "oklch" && /^\s*from\s/.test(inner)) {
      out += scaleRelativeOklch(inner, arithmetic);
      wrapped += 1;
      continue;
    }
    if (fn[1] === "oklch") {
      const scaled = scaleBareOklch(whole, inner, arithmetic);
      out += scaled ?? whole;
      if (scaled) wrapped += 1;
      continue;
    }
    if (fn[1].startsWith("hsl") || arithmetic.wrapsAchromatic || isChromaticLiteral(whole)) {
      out += `oklch(from ${whole} l ${arithmetic.chroma("c")} calc(h + ${shift}))`;
      wrapped += 1;
    } else {
      out += whole;
    }
  }

  return { text: out, wrapped };
}

function matchingParen(text: string, open: number): number {
  let depth = 0;
  for (let i = open; i < text.length; i += 1) {
    if (text[i] === "(") depth += 1;
    else if (text[i] === ")") {
      depth -= 1;
      if (depth === 0) return i;
    }
  }
  throw new Error(`Unbalanced parentheses in token value: ${text}`);
}

function scaleRelativeOklch(inner: string, arithmetic: ChromaArithmetic): string {
  const afterFrom = inner.trim().replace(/^from\s+/, "");
  const parts = splitTopLevel(afterFrom);
  if (parts.length < 4) throw new Error(`Unrecognised relative oklch: oklch(${inner})`);
  const c = parts[2]!;
  const scaled = c.startsWith("calc(") ? arithmetic.chroma(`(${c.slice(5, -1)})`) : arithmetic.chroma(c);
  const tail = parts.length > 4 ? ` ${parts.slice(4).join(" ")}` : "";
  return `oklch(from ${parts[0]} ${parts[1]} ${scaled} ${rotateHue(parts[3]!, arithmetic.shift)}${tail})`;
}

function rotateHue(hue: string, shift: string): string {
  if (hue.startsWith("calc(")) return `calc((${hue.slice(5, -1)}) + ${shift})`;
  const unitless = /^(-?(?:\d+\.?\d*|\.\d+))deg$/.exec(hue)?.[1] ?? hue;
  return `calc(${unitless} + ${shift})`;
}

function scaleBareOklch(
  whole: string,
  inner: string,
  arithmetic: ChromaArithmetic,
): string | null {
  const parts = splitTopLevel(inner.trim());
  const chroma = Number(parts[1]);
  if (!Number.isFinite(chroma)) {
    return `oklch(from ${whole} l ${arithmetic.chroma("c")} calc(h + ${arithmetic.shift}))`;
  }
  if (chroma < ACHROMATIC_CHROMA && !arithmetic.wrapsAchromatic) return null;
  const tail = parts.length > 3 ? ` ${parts.slice(3).join(" ")}` : "";
  return `oklch(${parts[0]} ${arithmetic.chroma(parts[1]!)} ${rotateHue(parts[2]!, arithmetic.shift)}${tail})`;
}

function splitTopLevel(text: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let current = "";
  for (const char of text) {
    if (char === "(") depth += 1;
    else if (char === ")") depth -= 1;
    if (depth === 0 && /\s/.test(char)) {
      if (current) parts.push(current);
      current = "";
    } else {
      current += char;
    }
  }
  if (current) parts.push(current);
  return parts;
}

function surfaceBlockSelector(theme: string): string {
  return `html[${CHROMA_ATTRIBUTE}]:not([data-surface])[data-theme="${theme}"]${NOT_PRO}`;
}

function accentBlockSelector(theme: string): string {
  return `html[${CHROMA_ATTRIBUTE}]:not([data-accent])[data-theme="${theme}"]${NOT_PRO}`;
}

/** Dark chrome islands inside a light Fun page wear the dark accent. */
const CHROME_DARK_ACCENT_SELECTOR =
  `html[${CHROMA_ATTRIBUTE}]:not([data-accent])[data-theme="light"]${NOT_PRO} .${CHROME_DARK_CLASS}`;

function proAccentBlockSelector(theme: string): string {
  return `html[${CHROMA_ATTRIBUTE}]:not([data-accent])[data-theme="${theme}"][data-visual-style="pro"]`;
}

function proSurfaceBlockSelector(theme: string): string {
  return `html[${CHROMA_ATTRIBUTE}]:not([data-surface])[data-theme="${theme}"][data-visual-style="pro"]`;
}

function wikiAccentBlockSelector(theme: string): string {
  return `html[${CHROMA_ATTRIBUTE}]:not([data-accent])[data-theme="${theme}"][data-visual-style="wiki"]`;
}

function wikiSurfaceBlockSelector(theme: string): string {
  return `html[${CHROMA_ATTRIBUTE}]:not([data-surface])[data-theme="${theme}"][data-visual-style="wiki"]`;
}

type AxisProperties = {
  readonly gain: string;
  readonly level: string;
  readonly hue: string;
};

const SURFACE_AXIS: AxisProperties = {
  gain: SURFACE_GAIN_PROPERTY,
  level: SURFACE_LEVEL_PROPERTY,
  hue: SURFACE_HUE_PROPERTY,
};

const ACCENT_AXIS: AxisProperties = {
  gain: ACCENT_GAIN_PROPERTY,
  level: ACCENT_LEVEL_PROPERTY,
  hue: ACCENT_HUE_PROPERTY,
};

function chromaBlock(
  selectors: readonly string[],
  tokens: SchemeTokens,
  axis: AxisProperties,
  authored: number,
): string {
  const declarations: string[] = [];
  for (const [token, value] of Object.entries(tokens)) {
    const { text, wrapped } = wrapChromaValue(value, axis.gain, axis.hue);
    if (wrapped > 0) declarations.push(`  ${token}: ${text};`);
  }
  if (declarations.length === 0) return "";
  const denominator = authored.toFixed(4);
  const gain = `  ${axis.gain}: calc(var(${axis.level}, ${denominator}) / ${denominator});`;
  return `${selectors.join(",\n")} {\n${gain}\n${declarations.join("\n")}\n}\n`;
}

export const PRO_SURFACE_CHROMA_DELTA = { dark: 0.05, light: 0.06 } as const;

function additiveChromaBlock(
  selectors: readonly string[],
  tokens: SchemeTokens,
  axis: AxisProperties,
  delta: number,
): string {
  const deltaExpression = `${delta.toFixed(4)} * var(${axis.level}, 0)`;
  const declarations = Object.entries(tokens).map(([token, value]) => {
    const { text, wrapped } = wrapAdditiveChromaValue(value, deltaExpression, axis.hue);
    if (wrapped === 0) {
      throw new Error(`Pro surface seed ${token} holds no colour literal: ${value}`);
    }
    return `  ${token}: ${text};`;
  });
  return `${selectors.join(",\n")} {\n${declarations.join("\n")}\n}\n`;
}

function wikiAccentBlock(theme: "dark" | "light"): string {
  const denominator = DEFAULT_APPEARANCE_COLORS.wiki[theme].accentLevel.toFixed(4);
  const angle = `calc(var(${ACCENT_AXIS.hue}, 0) * 1deg)`;
  const gain = `var(${ACCENT_AXIS.gain})`;
  const cosine = `var(${ACCENT_COSINE_PROPERTY})`;
  const sine = `var(${ACCENT_SINE_PROPERTY})`;
  const declarations = [
    `  ${ACCENT_AXIS.gain}: calc(var(${ACCENT_AXIS.level}, ${denominator}) / ${denominator});`,
    `  ${ACCENT_COSINE_PROPERTY}: cos(${angle});`,
    `  ${ACCENT_SINE_PROPERTY}: sin(${angle});`,
    ...WIKI_ACCENT_SEEDS[theme].map(
      (name) =>
        `  ${wikiTokenProperty(name)}: oklab(from var(${wikiSeedProperty(name)}) l calc(${gain} * (a * ${cosine} - b * ${sine})) calc(${gain} * (a * ${sine} + b * ${cosine})));`,
    ),
  ];
  return `${wikiAccentBlockSelector(theme)} {\n${declarations.join("\n")}\n}\n`;
}

function wikiSurfaceBlock(theme: "dark" | "light"): string {
  const chroma = WIKI_SURFACE_TINT_CHROMA[theme].toFixed(4);
  const share = `calc(var(${SURFACE_AXIS.level}, 0) * 100%)`;
  const declarations = WIKI_SURFACE_SEEDS[theme].map((name) => {
    const seed = `var(${wikiSeedProperty(name)})`;
    return `  ${wikiTokenProperty(name)}: color-mix(in oklab, ${seed}, oklch(from ${seed} l ${chroma} var(${SURFACE_AXIS.hue}, 0)) ${share});`;
  });
  return `${wikiSurfaceBlockSelector(theme)} {\n${declarations.join("\n")}\n}\n`;
}

/** Fun dark at its default coordinates, resolved at build time so default readers load no chroma sheet. */
export const CHROMA_DEFAULTS_STYLESHEET_PATH = "src/styles/chroma-fun-dark-defaults.generated.css";

function bakeChromaValue(value: string, gain: number, shift: number): { text: string; wrapped: number } {
  const { text, wrapped } = rewriteChromaValue(value, {
    chroma: (expression) => `calc(${expression} * ${gain})`,
    shift: String(shift),
    wrapsAchromatic: false,
  });
  if (wrapped === 0) return { text, wrapped };
  // Bare oklch() literals keep their own channels, scaled by number-only calc()s.
  const folded = resolveRelativeOklch(text).replace(
    /calc\(\s*(-?[\d.]+)\s*([+*])\s*(-?[\d.]+)\s*\)/g,
    (_, left: string, operator: string, right: string) =>
      operator === "*"
        ? fixed(Number(left) * Number(right), 5)
        : fixed((((Number(left) + Number(right)) % 360) + 360) % 360, 3),
  );
  if (folded.includes("var(") && !value.includes("var(")) throw new Error(`Unresolved axis in ${value}`);
  return { text: folded, wrapped };
}

const CHANNEL_EXPRESSION = /^[\d.\s+\-*/()lcha]*$/;

function evaluateChannel(expression: string, channels: Record<"l" | "c" | "h" | "alpha", number>): number {
  const arithmetic = expression.replace(/calc\(/g, "(");
  if (!CHANNEL_EXPRESSION.test(arithmetic.replace(/alpha/g, "a"))) {
    throw new Error(`Cannot resolve channel expression: ${expression}`);
  }
  const resolved = arithmetic
    .replace(/\balpha\b/g, String(channels.alpha))
    .replace(/\b[lch]\b/g, (name) => String(channels[name as "l" | "c" | "h"]));
  if (!/^[\d.\s+\-*/()e]*$/.test(resolved)) throw new Error(`Cannot resolve channel expression: ${expression}`);
  const result = Function(`"use strict"; return (${resolved});`)() as number;
  if (!Number.isFinite(result)) throw new Error(`Channel expression is not finite: ${expression}`);
  return result;
}

const fixed = (value: number, digits: number) => Number(value.toFixed(digits)).toString();

function oklchLiteral(l: number, c: number, h: number, alpha: number): string {
  const hue = ((h % 360) + 360) % 360;
  const channels = `${fixed(l, 5)} ${fixed(Math.max(c, 0), 5)} ${fixed(hue, 3)}`;
  return alpha >= 1 ? `oklch(${channels})` : `oklch(${channels} / ${fixed(alpha, 6)})`;
}

/** Replaces every relative oklch() whose origin is a literal, innermost first, with the colour it resolves to. */
function resolveRelativeOklch(text: string): string {
  let out = text;
  for (;;) {
    const start = out.lastIndexOf("oklch(from ");
    if (start < 0) return out;
    const close = matchingParen(out, start + "oklch".length);
    const inner = out.slice(start + "oklch(from ".length, close);
    const parts = splitTopLevel(inner.trim());
    const origin = parseOklchLiteral(parts[0]!);
    if (!origin || parts.length < 4) throw new Error(`Cannot resolve relative colour: ${out.slice(start, close + 1)}`);
    // Browsers keep a hex or comma-separated rgba() colour's alpha in eight bits.
    const legacy = parts[0]!.startsWith("#") || /^rgba?\([^/]*,/.test(parts[0]!);
    const alpha = legacy ? Math.round(origin.alpha * 255) / 255 : origin.alpha;
    const channels = { l: origin.l, c: origin.c, h: origin.h, alpha };
    const alphaPart = parts.length > 4 ? parts.slice(4).join(" ").replace(/^\/\s*/, "") : null;
    const literal = oklchLiteral(
      evaluateChannel(parts[1]!, channels),
      evaluateChannel(parts[2]!, channels),
      evaluateChannel(parts[3]!, channels),
      alphaPart === null ? alpha : evaluateChannel(alphaPart, channels),
    );
    out = `${out.slice(0, start)}${literal}${out.slice(close + 1)}`;
  }
}

/**
 * Every token the Fun dark chroma sheet rewrites, evaluated at Fun dark's
 * default coordinates. Keyed on data-chroma="default", which the bootstrap
 * and the provider write only at those coordinates, so the values match what
 * the sheet would paint there.
 */
export function buildChromaDefaultsStylesheet(): string {
  const defaults = DEFAULT_APPEARANCE_COLORS.fun.dark;
  const surfaceTokens = (surfaceFunTokens as Record<string, ColourwayTokens>)[BASE_SURFACE_ID]!.dark;
  const accentTokens = (accentFunTokens as Record<string, ColourwayTokens>)[BASE_ACCENT_ID]!.dark;
  const axes = [
    [surfaceTokens, defaults.surfaceLevel / Number(authoredLevel(BASE_SURFACE_TINT.dark).toFixed(4)), defaults.surfaceHue],
    [accentTokens, defaults.accentLevel / Number(authoredLevel(BASE_ACCENT_SWATCH).toFixed(4)), defaults.accentHue],
  ] as const;
  const declarations: string[] = [];
  for (const [tokens, gain, shift] of axes) {
    for (const [token, value] of Object.entries(tokens)) {
      const { text, wrapped } = bakeChromaValue(value, gain, shift);
      if (wrapped > 0) declarations.push(`  ${token}: ${text};`);
    }
  }
  const selector = `html[${CHROMA_ATTRIBUTE}="${CHROMA_DEFAULT_VALUE}"]:not([data-surface])[data-theme="dark"]${NOT_PRO}`;
  return `/* GENERATED FILE: do not edit by hand.
   Source: src/theme/chromaStylesheet.ts
   Regenerate: npm run generate:chroma-css
   Fun dark at its default surface and accent coordinates, resolved to plain
   colours so a default reader needs no chroma sheet before first paint. */

${selector} {\n${declarations.join("\n")}\n}\n`;
}

export function buildChromaLevels(): {
  surfaces: Record<string, { dark: number; light: number }>;
  accents: Record<string, number>;
} {
  return {
    surfaces: {
      [BASE_SURFACE_ID]: {
        dark: round4(authoredLevel(BASE_SURFACE_TINT.dark)),
        light: round4(authoredLevel(BASE_SURFACE_TINT.light)),
      },
    },
    accents: { [BASE_ACCENT_ID]: round4(authoredLevel(BASE_ACCENT_SWATCH)) },
  };
}

function round4(value: number): number {
  return Math.round(value * 10000) / 10000;
}

const HEADER = `/* GENERATED FILE: do not edit by hand.
   Source: src/theme/chromaStylesheet.ts
   Regenerate: npm run generate:chroma-css

   The saturation and hue appearance axes, one sheet per look and scheme.
   Never imported by the application bundle: the pre-paint bootstrap adds the
   reader's own on every page whose build leaves a colour axis unlocked,
   painting the reader's saved values or the site defaults. Fun dark at its
   defaults needs none: data-chroma="${CHROMA_DEFAULT_VALUE}" selects the resolved block in
   src/styles/chroma-fun-dark-defaults.generated.css. Every block requires html[${CHROMA_ATTRIBUTE}]
   and computes one gain, level ÷ authored-level, applied to the chroma of
   every chromatic literal in the base palette's tokens through relative
   colour syntax, while each literal's hue slot gains + var(--dw-*-hue, 0),
   a bare number of degrees, since the h channel is a number inside calc().
   Lightness is never touched, and hue is periodic in oklch() so plain
   addition needs no wrap-around. Unset properties fall back to the authored
   denominator and 0, so a matched block with nothing on its axis is inert.

   The whole sheet is wrapped in @supports on that exact grammar: a browser
   whose relative colour syntax types h as an angle (Safari 16.4 to 17.x) or
   lacks the syntax (Safari 16.3 and older) would otherwise turn every
   rewritten token invalid and paint the accent, logo and panels blank. The
   bootstrap and the provider probe CSS.supports with the same expression
   before engaging the attribute.

   The harm-reduction ramp, dose tiers and plateau tiers are structurally
   absent: the Fun blocks' input token maps are filtered by paletteTokenRole,
   which routes every semantic family away from the appearance axes, and the
   Pro blocks re-seat only --ei-* seeds: the nine accent seeds and the eight
   surface-material seeds. Fun blocks carry the same :where() Pro guard as
   the base sheets; the Pro blocks are keyed [data-visual-style="pro"]. The
   Pro accent's gain denominator is the Pro ramp's own --ei-accent level per
   scheme; the Pro surface family is authored (near-)achromatic, with no level to
   divide by, so its blocks ADD chroma, calc(c + K * var(--dw-surface-level, 0)),
   and an unset level or Pro's own default level 0 resolves the authored
   charcoal exactly. Only the base colourways exist now; every other look is
   a (hue, level) point.

   The Wiki blocks are keyed [data-visual-style="wiki"] and read their seeds
   by name, var(--w-seed-*), from src/styles/wiki-theme.css, so that sheet
   stays the only place a Wiki colour is authored. The accent block rotates
   each accent seed's oklab a and b by the hue and scales them by
   level / default-level. It works in oklab because relative oklch() reads a
   pale seed such as the hover wash as hueless and would rotate it from 0.
   Wiki's default (hue 0 at its default level) is a rotation of 0 at a gain
   of exactly 1 and resolves the authored MediaWiki blue. The surface block
   mixes each paper seed toward a tint of the same lightness at the chosen
   hue, an absolute hue because the neutral greys carry none of their own; at
   level 0 the mix share is 0% and the authored paper is returned unchanged. */
`;

const SHORT_HEADER = `/* GENERATED FILE: do not edit by hand.
   Source: src/theme/chromaStylesheet.ts
   Regenerate: npm run generate:chroma-css
   See appearance-chroma-fun-dark.css for how the appearance axes work. */
`;

const SUPPORTS_OPEN = `@supports (color: ${CHROMA_SUPPORT_PROBE}) {\n`;

export const CHROMA_SHEET_KEYS: readonly ChromaSheetKey[] = [
  "fun-dark",
  "fun-light",
  "pro-dark",
  "pro-light",
  "wiki-dark",
  "wiki-light",
];

export function buildChromaStylesheets(): Record<ChromaSheetKey, string> {
  const blocks = Object.fromEntries(CHROMA_SHEET_KEYS.map((key) => [key, [] as string[]])) as Record<
    ChromaSheetKey,
    string[]
  >;

  const surfaceTokens = (surfaceFunTokens as Record<string, ColourwayTokens>)[BASE_SURFACE_ID];
  if (!surfaceTokens) throw new Error(`No generated tokens for surface "${BASE_SURFACE_ID}"`);
  const accentTokens = (accentFunTokens as Record<string, ColourwayTokens>)[BASE_ACCENT_ID];
  if (!accentTokens) throw new Error(`No generated tokens for accent "${BASE_ACCENT_ID}"`);
  const accentLevel = authoredLevel(BASE_ACCENT_SWATCH);

  for (const theme of ["dark", "light"] as const) {
    blocks[`fun-${theme}`].push(
      chromaBlock(
        [surfaceBlockSelector(theme)],
        surfaceTokens[theme],
        SURFACE_AXIS,
        authoredLevel(BASE_SURFACE_TINT[theme]),
      ),
    );
    blocks[`pro-${theme}`].push(
      additiveChromaBlock(
        [proSurfaceBlockSelector(theme)],
        { ...BASE_SURFACE_PRO_SEEDS[theme] },
        SURFACE_AXIS,
        PRO_SURFACE_CHROMA_DELTA[theme],
      ),
    );
  }

  blocks["fun-light"].push(
    chromaBlock([CHROME_DARK_ACCENT_SELECTOR], accentTokens.dark, ACCENT_AXIS, accentLevel),
  );
  for (const theme of ["dark", "light"] as const) {
    blocks[`fun-${theme}`].push(
      chromaBlock([accentBlockSelector(theme)], accentTokens[theme], ACCENT_AXIS, accentLevel),
    );
    const seed = proAccentRepresentativeSeed(BASE_ACCENT_PRO_SEEDS, theme);
    if (seed !== null) {
      blocks[`pro-${theme}`].push(
        chromaBlock(
          [proAccentBlockSelector(theme)],
          { ...BASE_ACCENT_PRO_SEEDS[theme] },
          ACCENT_AXIS,
          authoredLevel(seed),
        ),
      );
    }
    blocks[`wiki-${theme}`].push(wikiSurfaceBlock(theme), wikiAccentBlock(theme));
  }

  return Object.fromEntries(
    CHROMA_SHEET_KEYS.map((key) => [
      key,
      `${key === "fun-dark" ? HEADER : SHORT_HEADER}\n${SUPPORTS_OPEN}${blocks[key].filter(Boolean).join("\n")}}\n`,
    ]),
  ) as Record<ChromaSheetKey, string>;
}
