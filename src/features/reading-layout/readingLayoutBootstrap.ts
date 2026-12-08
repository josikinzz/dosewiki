export const READING_LAYOUT_STORAGE_KEY = "dosewiki-reading-layout";
export const READING_LAYOUT_STYLE_ID = "reading-layout-order";

export const GUIDE_SECTION_ORDER = [
  "subjective-effects",
  "reagent-testing",
  "pharmacology",
  "interactions",
  "tolerance",
  "harm-potential",
  "history-culture",
  "trip-reports",
  "legality",
] as const;

export const REFERENCE_SECTION_ORDER = [
  "pharmacology",
  "subjective-effects",
  "tolerance",
  "interactions",
  "harm-potential",
  "reagent-testing",
  "history-culture",
  "legality",
  "trip-reports",
] as const;

export function buildSectionOrderCss(order: readonly string[]): string {
  return order
    .map(
      (id, index) =>
        `.theme-article-reorder>[data-section="${id}"]{order:${index + 1}}`,
    )
    .join("");
}

export const readingLayoutBootstrapScript = `(function(){try{var d=document.documentElement;var v=localStorage.getItem(${JSON.stringify(READING_LAYOUT_STORAGE_KEY)});var o=null;var m=null;if(v==="reference"){o=${JSON.stringify(REFERENCE_SECTION_ORDER)};m="reference";}else if(v&&v.charAt(0)==="["){o=JSON.parse(v).filter(function(id){return typeof id==="string"&&/^[a-z-]+$/.test(id);});m="custom";}if(o&&o.length){d.dataset.readingLayout=m;var s=document.createElement("style");s.id=${JSON.stringify(READING_LAYOUT_STYLE_ID)};s.textContent=o.map(function(id,i){return '.theme-article-reorder>[data-section="'+id+'"]{order:'+(i+1)+'}';}).join("");document.head.appendChild(s);}}catch(e){}})();`;
