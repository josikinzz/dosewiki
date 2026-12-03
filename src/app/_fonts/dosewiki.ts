import localFont from "next/font/local";
import { LATIN_EXT_UNICODE_RANGE, LATIN_UNICODE_RANGE, fontFaceRule } from "./unicodeRanges";

export const siteFont = localFont({
  variable: "--font-display",
  display: "swap",
  src: [
    {
      path: "../../../public/fonts/Blinker-Regular.woff2",
      weight: "400",
      style: "normal",
    },
    {
      path: "../../../public/fonts/Blinker-SemiBold.woff2",
      weight: "600",
      style: "normal",
    },
  ],
});

export const bodyFont = localFont({
  variable: "--font-body",
  display: "swap",
  declarations: [
    {
      prop: "unicode-range",
      value:
        "U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD",
    },
  ],
  src: [
    {
      path: "../../../public/fonts/inter/inter-variable-normal-latin.woff2",
      weight: "100 900",
      style: "normal",
    },
  ],
});

export const proFont = localFont({
  variable: "--font-pro",
  display: "swap",
  preload: false,
  declarations: [
    {
      prop: "unicode-range",
      value:
        "U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD",
    },
  ],
  src: [
    {
      path: "../../../public/fonts/titillium-web/titillium-web-400-normal-latin.woff2",
      weight: "400",
      style: "normal",
    },
    {
      path: "../../../public/fonts/titillium-web/titillium-web-400-italic-latin.woff2",
      weight: "400",
      style: "italic",
    },
    {
      path: "../../../public/fonts/titillium-web/titillium-web-600-normal-latin.woff2",
      weight: "600",
      style: "normal",
    },
    {
      path: "../../../public/fonts/titillium-web/titillium-web-700-normal-latin.woff2",
      weight: "700",
      style: "normal",
    },
  ],
});

export const dyslexicFont = localFont({
  variable: "--font-dyslexic",
  display: "swap",
  preload: false,
  declarations: [
    {
      prop: "unicode-range",
      value:
        "U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD",
    },
  ],
  src: [
    {
      path: "../../../public/fonts/lexend/lexend-variable-normal-latin.woff2",
      weight: "100 900",
      style: "normal",
    },
  ],
});

export const monoFont = localFont({
  variable: "--font-jetbrains-mono",
  display: "swap",
  preload: false,
  adjustFontFallback: false,
  declarations: [
    {
      prop: "unicode-range",
      value:
        "U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD",
    },
  ],
  src: [
    {
      path: "../../../public/fonts/jetbrains-mono/jetbrains-mono-variable-normal-latin.woff2",
      weight: "100 800",
      style: "normal",
    },
    {
      path: "../../../public/fonts/jetbrains-mono/jetbrains-mono-variable-italic-latin.woff2",
      weight: "100 800",
      style: "italic",
    },
  ],
});

export const supplementalFontFaces = [
  fontFaceRule(bodyFont, "/fonts/inter/inter-variable-italic-latin.woff2", "100 900", "italic", LATIN_UNICODE_RANGE),
  fontFaceRule(bodyFont, "/fonts/inter/inter-variable-normal-latin-ext.woff2", "100 900", "normal", LATIN_EXT_UNICODE_RANGE),
  fontFaceRule(bodyFont, "/fonts/inter/inter-variable-italic-latin-ext.woff2", "100 900", "italic", LATIN_EXT_UNICODE_RANGE),
  fontFaceRule(proFont, "/fonts/titillium-web/titillium-web-400-normal-latin-ext.woff2", "400", "normal", LATIN_EXT_UNICODE_RANGE),
  fontFaceRule(proFont, "/fonts/titillium-web/titillium-web-400-italic-latin-ext.woff2", "400", "italic", LATIN_EXT_UNICODE_RANGE),
  fontFaceRule(proFont, "/fonts/titillium-web/titillium-web-600-normal-latin-ext.woff2", "600", "normal", LATIN_EXT_UNICODE_RANGE),
  fontFaceRule(proFont, "/fonts/titillium-web/titillium-web-700-normal-latin-ext.woff2", "700", "normal", LATIN_EXT_UNICODE_RANGE),
  fontFaceRule(dyslexicFont, "/fonts/lexend/lexend-variable-normal-latin-ext.woff2", "100 900", "normal", LATIN_EXT_UNICODE_RANGE),
  fontFaceRule(monoFont, "/fonts/jetbrains-mono/jetbrains-mono-variable-normal-latin-ext.woff2", "100 800", "normal", LATIN_EXT_UNICODE_RANGE),
  fontFaceRule(monoFont, "/fonts/jetbrains-mono/jetbrains-mono-variable-italic-latin-ext.woff2", "100 800", "italic", LATIN_EXT_UNICODE_RANGE),
].join("");
