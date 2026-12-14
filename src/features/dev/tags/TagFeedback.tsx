import { Notice } from "@/features/dev/components";

import type { TagNoticeState } from "./types";

export function TagFeedback({ notice }: { notice: TagNoticeState }) {
  return (
    <Notice placement="inline" tone={notice.type === "error" ? "danger" : notice.type}>
      {notice.message}
    </Notice>
  );
}
