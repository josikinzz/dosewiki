"use client";

import { useEffect, useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { EditorCheckbox, EditorField, EditorPanel, LoadErrorState, Notice, type NoticeMessage } from "@/features/dev/components";
import { languageLabel } from "../glossary/glossaryModel";
import { fetchCredit, saveCredit, type CreditSetting as Credit } from "./proofreadingModel";

export function CreditSetting({ translating, proofreading }: { translating: boolean; proofreading: boolean }) {
  const [saved, setSaved] = useState<Credit | null>(null);
  const [enabled, setEnabled] = useState(false);
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<NoticeMessage | null>(null);
  const [busy, setBusy] = useState(false);

  const load = async () => {
    setError(null);
    try {
      const credit = await fetchCredit();
      setSaved(credit);
      setEnabled(credit.displayName !== null);
      setName(credit.displayName ?? "");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to load your credit setting.");
    }
  };
  useEffect(() => { void load(); }, []);

  const save = async () => {
    setBusy(true);
    setNotice(null);
    try {
      const credit = await saveCredit(enabled ? name : null);
      setSaved(credit);
      setName(credit.displayName ?? "");
      setEnabled(credit.displayName !== null);
      setNotice({ tone: "success", message: credit.displayName ? `Public credit saved as “${credit.displayName}”.` : "Credit is off. Your name will disappear when the pages refresh." });
    } catch (cause) {
      setNotice({ tone: "danger", message: cause instanceof Error ? cause.message : "Unable to save." });
    } finally {
      setBusy(false);
    }
  };

  if (error) return <LoadErrorState message={error} what="your credit setting" onRetry={() => void load()} />;
  const changed = saved !== null && (enabled ? name.trim() : null) !== saved.displayName;
  return (
    <EditorPanel className="max-w-2xl space-y-4 p-4 sm:p-5">
      <div className="space-y-1">
        <h3 className="theme-text-primary text-base font-semibold">Public translation credit</h3>
        <p className="theme-text-muted text-sm">
          Credit is optional. {proofreading && "If a translator accepts your suggestion, your chosen name can appear on that language’s About page. "}Your email and username stay private.
        </p>
        {translating ? (
          <p className="theme-text-muted text-sm">
            Approving a paragraph qualifies you for that language’s About page. A page you helped review can credit you once every paragraph is approved.
          </p>
        ) : null}
      </div>
      <EditorCheckbox
        label="Credit me publicly"
        description={proofreading ? "Translators see this name on your suggestions when credit is on. Otherwise they see “a proofreader”." : undefined}
        checked={enabled}
        disabled={saved === null || busy}
        onChange={(event) => setEnabled(event.target.checked)}
      />
      {enabled ? (
        <EditorField label="Display name" description="Use 2 to 60 letters, digits, spaces or simple punctuation. Avoid links, email addresses, domains, staff titles and names that resemble another contributor’s.">
          {(control) => <Input {...control} inputSize="sm" disabled={busy} value={name} maxLength={60} onChange={(event) => setName(event.target.value)} />}
        </EditorField>
      ) : null}
      {saved?.locales.length ? <p className="theme-text-faint text-xs">Eligible for credit in {saved.locales.map(languageLabel).join(", ")}</p> : null}
      {notice ? <Notice tone={notice.tone} placement="inline" message={notice.message} /> : null}
      <Button type="button" variant="accent" size="sm" disabled={!changed || busy || (enabled && name.trim().length < 2)} onClick={() => void save()}>{busy ? "Saving" : "Save credit setting"}</Button>
    </EditorPanel>
  );
}
