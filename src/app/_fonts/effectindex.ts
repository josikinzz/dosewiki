import localFont from "next/font/local";
import { LATIN_EXT_UNICODE_RANGE, fontFaceRule } from "./unicodeRanges";

export const siteFont = localFont({
  variable: "--font-display",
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

export const proFont = siteFont;

export const bodyFont = null;

export const dyslexicFont = null;

export const monoFont = null;

export const supplementalFontFaces = [
  fontFaceRule(siteFont, "/fonts/titillium-web/titillium-web-400-normal-latin-ext.woff2", "400", "normal", LATIN_EXT_UNICODE_RANGE),
  fontFaceRule(siteFont, "/fonts/titillium-web/titillium-web-400-italic-latin-ext.woff2", "400", "italic", LATIN_EXT_UNICODE_RANGE),
  fontFaceRule(siteFont, "/fonts/titillium-web/titillium-web-600-normal-latin-ext.woff2", "600", "normal", LATIN_EXT_UNICODE_RANGE),
  fontFaceRule(siteFont, "/fonts/titillium-web/titillium-web-700-normal-latin-ext.woff2", "700", "normal", LATIN_EXT_UNICODE_RANGE),
].join("");
