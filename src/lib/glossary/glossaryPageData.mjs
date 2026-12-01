export const GLOSSARY_PAGE_PATH = "/glossary";
export const GLOSSARY_PAGE_DATA_PATH = "/glossary-page.json";
export const GLOSSARY_EXAMPLES_VIEW = "examples";

export function glossaryExamplesHref(locale) {
  return `${GLOSSARY_PAGE_DATA_PATH}?locale=${encodeURIComponent(locale)}&view=${GLOSSARY_EXAMPLES_VIEW}`;
}
