export const GLOSSARY_MARKDOWN_PATH = "/glossary.md";
export const GLOSSARY_JSON_PATH = "/api/v1/glossary";

export function glossaryMarkdownHref(locale: string): string {
  return `${GLOSSARY_MARKDOWN_PATH}?${new URLSearchParams({ locale })}`;
}

export function glossaryJsonHref(locale: string): string {
  return locale === "en"
    ? GLOSSARY_JSON_PATH
    : `${GLOSSARY_JSON_PATH}?${new URLSearchParams({ locale })}`;
}

export function glossaryAlternateTypes(siteUrl: string, locale: string): Record<string, string> {
  const origin = siteUrl.replace(/\/$/, "");
  return {
    "text/markdown": `${origin}${glossaryMarkdownHref(locale)}`,
    "application/json": `${origin}${glossaryJsonHref(locale)}`,
  };
}
