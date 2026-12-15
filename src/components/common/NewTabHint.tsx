"use client";

import { useT } from "@/i18n/client";

/** Screen-reader notice for a link with `target="_blank"`. Renders nothing visible. */
export function NewTabHint() {
  const t = useT();
  return <span className="sr-only"> ({t("opens in a new tab")})</span>;
}
