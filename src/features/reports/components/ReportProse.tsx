import { cn } from "@/lib/utils";
import { englishFallbackAttributes } from "@server/translation/englishFallback";
import { splitReportParagraphs } from "../domain/tripReportIndex";

const REPORT_PROSE_CLASS = "theme-text-secondary type-supporting-copy whitespace-pre-line";

export function ReportProse({ content, className }: { content: string; className?: string }) {
  return (
    <div {...englishFallbackAttributes(content)} data-report-prose className={cn("flex flex-col gap-[0.9em]", className)}>
      {splitReportParagraphs(content).map((paragraph, index) => (
        <p key={index} className={REPORT_PROSE_CLASS}>
          {paragraph}
        </p>
      ))}
    </div>
  );
}
