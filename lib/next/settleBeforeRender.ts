import "server-only";

/**
 * A regenerated page costs an ISR write unless its output is byte-identical to
 * the stored copy. React writes streamed sections and metadata in the order
 * their reads finish, so racing reads change the bytes of an unchanged page.
 * Call this just before returning a page, with every read those sections and
 * the metadata wait on. The sections still report their own errors.
 */
export async function settleBeforeRender(reads: readonly unknown[]): Promise<void> {
  if (process.env.NEXT_PUBLIC_EDITOR_BUILD === "true") return;
  await Promise.allSettled(reads);
  // Metadata continues on its own promise chain; let it finish first.
  await new Promise((resolve) => setTimeout(resolve, 5));
}
