import localFont from "next/font/local";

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
  declarations: [{ prop: "font-family", value: "bodyFont" }],
  src: [
    {
      path: "../../../public/fonts/inter/inter-variable-normal-latin.woff2",
      weight: "100 900",
      style: "normal",
    },
  ],
});

// Joins the bodyFont family by name so italic text uses Inter's real italic
// face, served from a hashed /_next/static/media URL but never preloaded.
export const bodyItalicFont = localFont({
  variable: "--font-body-italic",
  display: "swap",
  preload: false,
  adjustFontFallback: false,
  declarations: [{ prop: "font-family", value: "bodyFont" }],
  src: [
    {
      path: "../../../public/fonts/inter/inter-variable-italic-latin.woff2",
      weight: "100 900",
      style: "italic",
    },
  ],
});

export const proFont = localFont({
  variable: "--font-pro",
  display: "swap",
  preload: false,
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
  src: [
    {
      path: "../../../public/fonts/lexend/lexend-variable-normal-latin.woff2",
      weight: "100 900",
      style: "normal",
    },
  ],
});

export const persianFont = localFont({
  variable: "--font-persian",
  display: "swap",
  preload: false,
  adjustFontFallback: false,
  src: [
    {
      path: "../../../public/fonts/vazirmatn/Vazirmatn-FD-NL-Regular.woff2",
      weight: "400",
      style: "normal",
    },
    {
      path: "../../../public/fonts/vazirmatn/Vazirmatn-FD-NL-Medium.woff2",
      weight: "500",
      style: "normal",
    },
    {
      path: "../../../public/fonts/vazirmatn/Vazirmatn-FD-NL-SemiBold.woff2",
      weight: "600",
      style: "normal",
    },
    {
      path: "../../../public/fonts/vazirmatn/Vazirmatn-FD-NL-Bold.woff2",
      weight: "700",
      style: "normal",
    },
  ],
});

export const arabicFont = localFont({
  variable: "--font-arabic",
  display: "swap",
  preload: false,
  adjustFontFallback: false,
  src: [
    {
      path: "../../../public/fonts/noto-sans-arabic/noto-sans-arabic-variable.woff2",
      weight: "100 900",
      style: "normal",
    },
  ],
});

export const devanagariFont = localFont({
  variable: "--font-devanagari",
  display: "swap",
  preload: false,
  adjustFontFallback: false,
  src: [
    {
      path: "../../../public/fonts/noto-sans-devanagari/noto-sans-devanagari-variable.woff2",
      weight: "100 900",
      style: "normal",
    },
  ],
});

// Blinker and Titillium Web have no Cyrillic, so Russian reads in Inter.
// Only html[lang="ru"] names this family; no other page downloads it.
export const cyrillicFont = localFont({
  variable: "--font-cyrillic",
  display: "swap",
  preload: false,
  adjustFontFallback: false,
  declarations: [{ prop: "unicode-range", value: "U+0301, U+0400-045F, U+0490-0491, U+04B0-04B1, U+2116" }],
  src: [
    {
      path: "../../../public/fonts/inter/inter-variable-normal-cyrillic.woff2",
      weight: "100 900",
      style: "normal",
    },
    {
      path: "../../../public/fonts/inter/inter-variable-italic-cyrillic.woff2",
      weight: "100 900",
      style: "italic",
    },
  ],
});
