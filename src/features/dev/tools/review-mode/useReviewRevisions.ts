"use client";

import { useCallback, useEffect, useState } from "react";
import { devFetch } from "../devFetch";
import type { PublishedRevisions } from "./reviewQueue";

type RevisionLookup =
  | { state: "checking" | "failed"; revisions: null }
  | { state: "ready"; revisions: PublishedRevisions };

export function usePublishedRevisions() {
  const [lookup, setLookup] = useState<RevisionLookup>({ state: "checking", revisions: null });
  const [attempt, setAttempt] = useState(0);
  const retry = useCallback(() => {
    setLookup({ state: "checking", revisions: null });
    setAttempt((value) => value + 1);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const failure = "Could not check published revisions.";
    void devFetch("/api/dev/review-revisions", {
      signal: controller.signal,
      messages: { failure, network: failure },
    }).then(({ revisions }) => {
      if (controller.signal.aborted) return;
      if (!revisions || typeof revisions !== "object" || Array.isArray(revisions)) throw new Error(failure);
      const valid = Object.entries(revisions).filter(
        (pair): pair is [string, string] => typeof pair[1] === "string" && /^[A-Za-z0-9]{1,128}$/.test(pair[1]),
      );
      if (!valid.length) throw new Error(failure);
      setLookup({ state: "ready", revisions: Object.fromEntries(valid) });
    }).catch(() => {
      if (!controller.signal.aborted) setLookup({ state: "failed", revisions: null });
    });
    return () => controller.abort();
  }, [attempt]);

  return { ...lookup, retry };
}
