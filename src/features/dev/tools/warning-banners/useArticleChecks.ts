import { useEffect, useState } from "react";
import { substanceHasCitationNeeded } from "@/lib/citations/citationTokens";
import { devFetch } from "../devFetch";
import type { ArticleChecks } from "./bannerCoverage";

// Targets don't carry citation status. Only read the selected article, never the entire library.
export function useArticleChecks(slug: string | null) {
  const [checks, setChecks] = useState<ArticleChecks>(new Map());
  useEffect(() => {
    if (!slug) return;
    const controller = new AbortController();
    const record = (value: boolean | null) => {
      if (!controller.signal.aborted) setChecks((previous) => new Map(previous).set(slug, value));
    };
    void devFetch(`/api/dev/editor-library?slug=${encodeURIComponent(slug)}`, {
      cache: "no-store",
      signal: controller.signal,
      messages: { network: "Article unavailable.", failure: "Could not check the article." },
    }).then(({ article }) => {
      const valid = article && typeof article === "object" && !Array.isArray(article)
        && Object.keys(article).length > 0 && (!("slug" in article) || article.slug === slug);
      record(valid ? substanceHasCitationNeeded(article) : null);
    }, () => record(null));
    return () => controller.abort();
  }, [slug]);
  return checks;
}
