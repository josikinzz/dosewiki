"use client";

import { useCallback, useEffect, useState } from "react";

import { Button } from "@/components/ui/button";
import { LoadErrorState, Notice, useConfirm } from "@/features/dev/components";
import { useWriteFreeze } from "@/features/dev/components/writeFreeze";
import { clearMemberCreditName, fetchMemberCreditName, type MemberRow } from "./membersModel";

export function MemberCreditName({ row, busy }: { row: MemberRow; busy: boolean }) {
  const [name, setName] = useState<string | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [clearError, setClearError] = useState<string | null>(null);
  const [clearing, setClearing] = useState(false);
  const { frozen } = useWriteFreeze();
  const { confirm, dialog } = useConfirm();
  const label = row.username ?? row.email;

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setName(await fetchMemberCreditName(row.email));
      setError(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to load the credit name.");
    } finally {
      setLoading(false);
    }
  }, [row.email]);
  useEffect(() => { void load(); }, [load]);

  const clear = async () => {
    setClearing(true);
    setClearError(null);
    try {
      await clearMemberCreditName(row.email);
      setName(null);
    } catch (cause) {
      setClearError(cause instanceof Error ? cause.message : "Unable to clear the credit name.");
    } finally {
      setClearing(false);
    }
  };

  if (!name && !error) return null;
  return (
    <section className="space-y-2 theme-divider-border border-t pt-4" aria-label="Translation credit">
      <h5 className="theme-text-secondary text-sm font-semibold">Translation credit</h5>
      {error ? (
        <div role="alert">
          <LoadErrorState what="the translation credit" message={error} busy={loading} onRetry={() => void load()} />
        </div>
      ) : null}
      {clearError ? <Notice tone="danger" placement="inline" message={clearError} /> : null}
      {name ? (
        <div className="flex flex-wrap items-center gap-3">
          <p className="theme-text-secondary text-sm">{`Public credit name: ${name}`}</p>
          <Button
            type="button"
            variant="ghostDestructive"
            size="sm"
            disabled={busy || clearing || frozen}
            onClick={() => confirm({
              title: `Clear the credit name of ${label}?`,
              description: `"${name}" disappears from reviewed pages and the About pages on their next render. ${label} can choose a new name later.`,
              confirmLabel: "Clear name",
              onConfirm: () => void clear(),
            })}
          >
            Clear name
          </Button>
        </div>
      ) : null}
      {dialog}
    </section>
  );
}
