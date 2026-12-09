export const READING_LAYOUT_STORAGE_KEY = "dosewiki-reading-layout";
export const READING_LAYOUT_STYLE_ID = "reading-layout-order";

export const GUIDE_SECTION_ORDER = [
  "introduction",
  "dosage-duration",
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
  "introduction",
  "dosage-duration",
  "pharmacology",
  "harm-potential",
  "history-culture",
  "legality",
  "subjective-effects",
  "interactions",
  "reagent-testing",
  "tolerance",
  "trip-reports",
] as const;

const INTRO_LEAD_CSS =
  '.theme-article-reorder>[data-section="introduction"]{margin-bottom:var(--article-intro-lead-adjust)}';

export function buildSectionOrderCss(order: readonly string[]): string {
  return (
    order
      .map(
        (id, index) =>
          `.theme-article-reorder>[data-section="${id}"]{order:${index + 1}}`,
      )
      .join("") + (order[0] === "introduction" ? INTRO_LEAD_CSS : "")
  );
}

export function normalizeSectionOrder(candidate: readonly unknown[]): string[] {
  const known: readonly string[] = GUIDE_SECTION_ORDER;
  const result: string[] = [];
  for (const id of candidate) {
    if (typeof id === "string" && known.includes(id) && !result.includes(id)) {
      result.push(id);
    }
  }
  const firstKept = known.findIndex((id) => result.includes(id));
  const leading = known.filter(
    (id, index) => index < firstKept && !result.includes(id),
  );
  const trailing = known.filter(
    (id, index) => index >= firstKept && !result.includes(id),
  );
  return [...leading, ...result, ...trailing];
}

export const readingLayoutBootstrapScript = `(function(){try{var d=document.documentElement;var g=${JSON.stringify(GUIDE_SECTION_ORDER)};var v=localStorage.getItem(${JSON.stringify(READING_LAYOUT_STORAGE_KEY)});var o=null;var m=null;if(v==="reference"){o=${JSON.stringify(REFERENCE_SECTION_ORDER)};m="reference";}else if(v&&v.charAt(0)==="["){var p=JSON.parse(v);if(Array.isArray(p)){var u=[];for(var j=0;j<p.length;j++){var id=p[j];if(typeof id==="string"&&g.indexOf(id)!==-1&&u.indexOf(id)===-1)u.push(id);}var f=-1;for(var a=0;a<g.length;a++){if(u.indexOf(g[a])!==-1){f=a;break;}}var l=[];var t=[];for(var k=0;k<g.length;k++){if(u.indexOf(g[k])===-1){if(k<f)l.push(g[k]);else t.push(g[k]);}}o=l.concat(u,t);m="custom";}}if(o&&o.length){d.dataset.readingLayout=m;var s=document.createElement("style");s.id=${JSON.stringify(READING_LAYOUT_STYLE_ID)};s.textContent=o.map(function(id,i){return '.theme-article-reorder>[data-section="'+id+'"]{order:'+(i+1)+'}';}).join("")+(o[0]==="introduction"?${JSON.stringify(INTRO_LEAD_CSS)}:"");document.head.appendChild(s);}}catch(e){}})();`;
