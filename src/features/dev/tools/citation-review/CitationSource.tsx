import { useState } from "react";
import { normalizeDoi, normalizePmid } from "../../../../../lib/citations/referenceIdentity.mjs";
import { Icon } from "@/components/common/Icon";
import { Button } from "@/components/ui/button";
import { Notice } from "@/features/dev/components";
import type { Reference } from "@/schema/substance/shared";
import type { CitationEvidenceSupport } from "./citationReviewModels";

function sourceUrl(reference?: Reference) {
  if (!reference) return null;
  if (reference.url && URL.canParse(reference.url)) {
    const url = new URL(reference.url);
    if (["http:", "https:"].includes(url.protocol) && !url.username && !url.password) return url.href;
  }
  const doi = normalizeDoi(reference.doi);
  if (/^10\.\d{4,9}\//.test(doi)) return `https://doi.org/${doi}`;
  const pmid = normalizePmid(reference.pmid);
  return pmid ? `https://pubmed.ncbi.nlm.nih.gov/${pmid}/` : null;
}

export function CitationSource({ support, reference }: { support: CitationEvidenceSupport; reference?: Reference }) {
  const [copy, setCopy] = useState<"copied" | "failed" | null>(null);
  const href = sourceUrl(reference);
  const name = support.sourceName || reference?.title || support.referenceId;
  const citation = [reference?.apaText || name, support.referenceId, support.sourceId].filter(Boolean).join(" · ");

  return (
    <figcaption className="theme-text-muted space-y-0.5 text-xs">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="theme-text-secondary font-medium">{name}</span>
        {href ? (
          <a
            className="theme-focus-ring theme-accent-underline text-dose-accent-strong inline-flex items-center gap-1 hover:underline [@media(pointer:coarse)]:min-h-11"
            href={href}
            target="_blank"
            rel="noopener noreferrer"
          >
            Open source<span className="sr-only"> {name} (new tab)</span>
            <Icon icon="lucide:arrow-up-right" size={14} />
          </a>
        ) : (
          <Button
            type="button"
            variant="link"
            size="auto"
            className="text-xs"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(citation);
                setCopy("copied");
              } catch {
                setCopy("failed");
              }
            }}
          >
            Copy reference<span className="sr-only"> {name}</span>
          </Button>
        )}
      </div>
      <span className="block [overflow-wrap:anywhere]">
        {[
          support.referenceId,
          support.sourceId !== support.referenceId ? support.sourceId : null,
          support.sourceType && support.sourceType !== "unknown" ? support.sourceType : null,
          support.quality ? `${support.quality} quality` : null,
        ].filter(Boolean).join(" · ")}
      </span>
      {copy === "copied" ? <Notice placement="inline" tone="success">Reference copied.</Notice> : null}
      {copy === "failed" ? (
        <Notice placement="inline" tone="danger">
          Copy failed. Select this reference to copy it manually. <span className="select-all">{citation}</span>
        </Notice>
      ) : null}
    </figcaption>
  );
}
