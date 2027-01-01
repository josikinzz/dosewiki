import { memo } from "react";
import { Icon, type IconName } from "@/components/common/Icon";
import { ReportProse } from "./ReportProse";

export const REPORT_HEADING_CLASS = "theme-accent-heading flex items-center gap-2.5 text-xl font-bold tracking-tight";

interface TextSectionProps {
  title: string;
  content: string;
  icon?: IconName;
}

export const TextSection = memo(function TextSection({
  title,
  content,
  icon,
}: TextSectionProps) {
  if (!content || content.trim().length === 0) {
    return null;
  }

  const resolvedIcon: IconName = icon ?? "lucide:book-open-text";

  return (
    <section>
      <h2 className={REPORT_HEADING_CLASS}>
        <Icon icon={resolvedIcon} size={24} />
        {title}
      </h2>
      <ReportProse content={content} className="mt-4" />
    </section>
  );
});
