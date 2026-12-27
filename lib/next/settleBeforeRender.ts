import "server-only";

import { getNotFoundCopy } from "./copyBlocks";

/**
 * A regenerated page costs an ISR write unless its output is byte-identical to
 * the stored copy. React writes the not-found boundary (part of every payload),
 * the metadata and the streamed sections in the order their reads finish, so
 * racing reads change the bytes of an unchanged page. These two waits fix the
 * order: not-found boundary, then metadata, then the page.
 */
async function settle(reads: readonly unknown[], pauseMs: number): Promise<void> {
  if (process.env.NEXT_PUBLIC_EDITOR_BUILD === "true") return;
  await Promise.allSettled([...reads, getNotFoundCopy()]);
  await new Promise((resolve) => setTimeout(resolve, pauseMs));
}

/** Call last in generateMetadata, after its own reads. */
export const settleBeforeMetadata = () => settle([], 5);

/**
 * Call just before returning the page, with every read that its streamed
 * sections and metadata wait on. The sections still report their own errors.
 */
export const settleBeforeRender = (reads: readonly unknown[]) => settle(reads, 15);
