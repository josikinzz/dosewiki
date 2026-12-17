"use client";

import Link from "next/link";
import { useEffect } from "react";
import { Button } from "@/components/ui/button";
import { reportClientError } from "@/lib/reportClientError";
import { StatusPageShell } from "../_components/StatusPageShell";

export default function ReviewError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    reportClientError(error, { boundary: "review" });
  }, [error]);

  return (
    <StatusPageShell
      badge="Review"
      badgeVariant="destructive"
      statusIcon="lucide:triangle-alert"
      statusTone="danger"
      title="Review could not load"
      description="Retry to reopen the review queue, or go back to the editor."
      actions={
        <>
          <Button type="button" onClick={reset}>Retry</Button>
          <Button asChild variant="outline">
            <Link href="/dev">Back to editor</Link>
          </Button>
        </>
      }
      minHeightClassName="min-h-[60vh]"
    />
  );
}
