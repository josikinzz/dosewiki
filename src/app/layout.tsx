import type { Metadata } from "next";
import { connection } from "next/server";
import { readingLayoutBootstrapScript } from "@/features/reading-layout/readingLayoutBootstrap";
import { PUBLIC_SITE, buildSiteAssetUrl, buildSiteUrl } from "@server/next/publicSite";
import { SITE_FLAVOR, SITE_FLAVOR_CONFIG } from "@/config/siteFlavor";
import { buildZodJitlessBootstrapScript } from "@server/next/zodBrowserPolicy";
import { PUBLIC_SPECULATION_RULES_SCRIPT } from "@server/next/speculationRules";
import {
  THEME_META_ID,
  buildThemeBootstrapScript,
  getAppearanceMetaColor,
  getInitialAppearance,
} from "@/theme";
import { chromaStylesheetHref, chromaStylesheetId } from "@/theme/appearanceChroma";
import {
  LIGHT_MODE_STYLESHEET_HREF,
  LIGHT_MODE_STYLESHEET_LINK_ID,
  LIGHT_MODE_STYLESHEET_REQUIRED,
  VISUAL_STYLE_STYLESHEETS,
} from "@/theme/appearanceSheets";
import { CoreIconSprite } from "@/components/common/CoreIconSprite";
import { DocumentRuntime } from "./_components/DocumentRuntime";
import { LocaleHtml } from "./_components/LocaleHtml";
import {
  arabicFont,
  bodyFont,
  bodyItalicFont,
  cyrillicFont,
  devanagariFont,
  dyslexicFont,
  persianFont,
  proFont,
  siteFont,
} from "./fonts";
import "@site-styles";
import themeLabBootstrap from "@/features/theme-lab/themeLabBootstrap.generated.json";

const initialAppearance = getInitialAppearance();
const initialThemeMetaColor = getAppearanceMetaColor(initialAppearance);
const initialStyleSheet = VISUAL_STYLE_STYLESHEETS[initialAppearance.visualStyle];
const themeBootstrap = buildThemeBootstrapScript();
// Default Fun dark readers are painted by the generated defaults block; the
// bootstrap links any other reader's sheet before first paint.
const bakesInitialChroma =
  SITE_FLAVOR_CONFIG.showSurfacePicker &&
  SITE_FLAVOR_CONFIG.showAccentPicker &&
  initialAppearance.visualStyle === "fun" &&
  initialAppearance.colorScheme === "dark";
const rendersChromaStylesheet =
  (SITE_FLAVOR_CONFIG.showSurfacePicker || SITE_FLAVOR_CONFIG.showAccentPicker) && !bakesInitialChroma;
const zodJitlessBootstrap = buildZodJitlessBootstrapScript();
const rootFontClassName = [
  siteFont.variable,
  bodyFont?.variable,
  bodyItalicFont?.variable,
  proFont.variable,
  dyslexicFont?.variable,
  persianFont?.variable,
  arabicFont?.variable,
  devanagariFont?.variable,
  cyrillicFont?.variable,
]
  .filter(Boolean)
  .join(" ");

export const metadata: Metadata = {
  title: SITE_FLAVOR_CONFIG.rootMetadata.title,
  description: SITE_FLAVOR_CONFIG.rootMetadata.description,
  keywords: [...SITE_FLAVOR_CONFIG.rootMetadata.keywords],
  authors: [{ name: SITE_FLAVOR_CONFIG.organization.contributorsName }],
  metadataBase: new URL(PUBLIC_SITE.url),
  alternates: {
    canonical: "/",
  },
  openGraph: {
    type: "website",
    siteName: PUBLIC_SITE.name,
    title: SITE_FLAVOR_CONFIG.rootMetadata.title,
    description: SITE_FLAVOR_CONFIG.rootMetadata.openGraphDescription,
    url: buildSiteUrl("/"),
    images: [
      {
        url: buildSiteAssetUrl(PUBLIC_SITE.socialCard.path),
        width: PUBLIC_SITE.socialCard.width,
        height: PUBLIC_SITE.socialCard.height,
        alt: `${PUBLIC_SITE.name} logo`,
      },
    ],
  },
  twitter: {
    card: "summary",
    title: SITE_FLAVOR_CONFIG.rootMetadata.title,
    description: SITE_FLAVOR_CONFIG.rootMetadata.twitterDescription,
    images: [buildSiteAssetUrl(PUBLIC_SITE.socialCard.path)],
  },
  icons: {
    icon: SITE_FLAVOR_CONFIG.faviconPath,
    apple: SITE_FLAVOR_CONFIG.appleTouchIconPath,
  },
  manifest: "/manifest.webmanifest",
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const editorBuild = process.env.NEXT_PUBLIC_EDITOR_BUILD === "true";
  if (editorBuild) await connection();
  return (
    <LocaleHtml
      data-site={SITE_FLAVOR}
      data-theme={initialAppearance.colorScheme}
      data-visual-style={initialAppearance.visualStyle}
      suppressHydrationWarning
      className={rootFontClassName}
    >
      <head>
        <meta id={THEME_META_ID} name="theme-color" content={initialThemeMetaColor} />
        {initialAppearance.colorScheme === "light" && LIGHT_MODE_STYLESHEET_REQUIRED ? (
          <link
            id={LIGHT_MODE_STYLESHEET_LINK_ID}
            rel="stylesheet"
            href={LIGHT_MODE_STYLESHEET_HREF}
          />
        ) : null}
        {initialStyleSheet ? (
          <link id={initialStyleSheet.id} rel="stylesheet" href={initialStyleSheet.href} />
        ) : null}
        {rendersChromaStylesheet ? (
          <link
            id={chromaStylesheetId(initialAppearance.visualStyle, initialAppearance.colorScheme)}
            rel="stylesheet"
            href={chromaStylesheetHref(initialAppearance.visualStyle, initialAppearance.colorScheme)}
          />
        ) : null}
        <script id="theme-bootstrap" dangerouslySetInnerHTML={{ __html: themeBootstrap }} />
        <script id="reading-layout-bootstrap" dangerouslySetInnerHTML={{ __html: readingLayoutBootstrapScript }} />
        <script id="zod-jitless-bootstrap" dangerouslySetInnerHTML={{ __html: zodJitlessBootstrap }} />
        {editorBuild ? null : (
          <script
            type="speculationrules"
            dangerouslySetInnerHTML={{ __html: PUBLIC_SPECULATION_RULES_SCRIPT }}
          />
        )}
        {editorBuild ? null : (
          <link
            rel="search"
            type="application/opensearchdescription+xml"
            title={PUBLIC_SITE.name}
            href="/opensearch.xml"
          />
        )}
        {SITE_FLAVOR === "dosewiki" ? (
          <script id="theme-lab-bootstrap" dangerouslySetInnerHTML={{ __html: themeLabBootstrap.script }} />
        ) : null}
      </head>
      <body className="app-container theme-page-shell relative">
        <CoreIconSprite />
        <DocumentRuntime>{children}</DocumentRuntime>
      </body>
    </LocaleHtml>
  );
}
