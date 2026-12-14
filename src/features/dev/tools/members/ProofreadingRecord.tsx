"use client";

import { useEffect, useState } from "react";

import { LoadErrorState } from "@/features/dev/components";
import { Button } from "@/components/ui/button";
import { approvedGlossaryLocales, approvedProofreadLocales, managedRoleFor, roleMeetsFloor } from "@/lib/auth/roles";
import { fetchProofreaderStats, type ProofreaderStats } from "../proofreading/proofreadingModel";
import type { MemberPermissionChange } from "./MemberPermissionFields";
import { formatLocaleNames, type MemberRow } from "./membersModel";

export function ProofreadingRecord({ row, busy, onGrant }: { row: MemberRow; busy: boolean; onGrant: (change: MemberPermissionChange) => void }) {
  const [stats, setStats] = useState<ProofreaderStats[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const proofreads = approvedProofreadLocales(row);
  useEffect(() => {
    let live = true;
    setLoading(true);
    fetchProofreaderStats(row.email)
      .then((next) => {
        if (!Array.isArray(next) || next.some((entry) =>
          !entry || typeof entry.locale !== "string" || !entry.locale ||
          ![entry.accepted, entry.edited, entry.declined, entry.pending].every((count) => Number.isInteger(count) && count >= 0)
        )) {
          throw new Error("The server returned an incomplete proofreading record.");
        }
        if (live) {
          setStats(next);
          setError(null);
        }
      })
      .catch((cause: unknown) => { if (live) setError(cause instanceof Error ? cause.message : "Unable to load the proofreading record."); })
      .finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, [row.email, attempt]);
  if (!proofreads.length && !stats?.length && !error) return null;
  const editor = roleMeetsFloor(row.role, "editor");
  const translating = roleMeetsFloor(row.role, "translator") ? approvedGlossaryLocales(row) : [];
  const grant = (locale: string) => onGrant({
    role: managedRoleFor(editor, true),
    glossaryLocales: [...new Set([...translating, locale])],
    proofreadLocales: proofreads.filter((code) => code !== locale),
  });
  const locales = [...new Set([...proofreads, ...(stats ?? []).map((entry) => entry.locale)])];
  return (
    <section className="space-y-3 theme-divider-border border-t pt-4" aria-label="Proofreading record">
      <h5 className="theme-text-secondary text-sm font-semibold">Proofreading record</h5>
      {error ? (
        <div role="alert">
          <LoadErrorState what="the proofreading record" message={error} busy={loading} onRetry={() => setAttempt((value) => value + 1)} />
        </div>
      ) : null}
      {stats === null && !error ? <p className="theme-text-faint text-sm">Loading</p> : null}
      {stats !== null ? (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="theme-text-faint text-left text-xs">
                <th scope="col" className="py-1 pr-3 font-medium">Language</th>
                <th scope="col" className="py-1 pr-3 font-medium tabular-nums">Accepted</th>
                <th scope="col" className="py-1 pr-3 font-medium tabular-nums">Edited, then accepted</th>
                <th scope="col" className="py-1 pr-3 font-medium tabular-nums">Declined</th>
                <th scope="col" className="py-1 pr-3 font-medium tabular-nums">Waiting</th>
                <th scope="col" className="py-1 font-medium"><span className="sr-only">Promote</span></th>
              </tr>
            </thead>
            <tbody>
              {locales.map((locale) => {
                const entry = stats.find((candidate) => candidate.locale === locale);
                return (
                  <tr key={locale} className="theme-text-secondary">
                    <th scope="row" className="py-1 pr-3 text-left font-normal">{formatLocaleNames([locale])}</th>
                    <td className="py-1 pr-3 tabular-nums">{entry?.accepted ?? 0}</td>
                    <td className="py-1 pr-3 tabular-nums">{entry?.edited ?? 0}</td>
                    <td className="py-1 pr-3 tabular-nums">{entry?.declined ?? 0}</td>
                    <td className="py-1 pr-3 tabular-nums">{entry?.pending ?? 0}</td>
                    <td className="py-1 text-right">
                      {translating.includes(locale) ? (
                        <span className="theme-text-faint text-xs">Translator</span>
                      ) : (
                        <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => grant(locale)}>Make translator</Button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : null}
      {stats && locales.some((locale) => !translating.includes(locale)) ? (
        <p className="theme-text-faint max-w-[65ch] text-xs">Make translator adds the Translator role for that language and asks you to confirm. Their suggestions stay in the record.</p>
      ) : null}
    </section>
  );
}
