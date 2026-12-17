"use client";

import { useEffect, useState } from "react";

import { glossaryFeedbackAdapter } from "../feedback/glossaryFeedbackAdapter";

export function useReaderSuggestionCount(locale: string | null, refresh: unknown): number | "unavailable" | null {
  const [result, setResult] = useState<{ locale: string; count: number | "unavailable" } | null>(null);
  useEffect(() => {
    if (!locale) return;
    let live = true;
    glossaryFeedbackAdapter(locale)
      .fetchPage({ status: "unresolved", search: "", sort: "newest", cursor: null })
      .then(({ counts }) => { if (live) setResult({ locale, count: counts.new + counts.reviewing }); })
      .catch(() => { if (live) setResult({ locale, count: "unavailable" }); });
    return () => { live = false; };
  }, [locale, refresh]);
  return result?.locale === locale ? result.count : null;
}
