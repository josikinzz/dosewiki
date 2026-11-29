"use client";

import { useEffect, useId, useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { EditorCheckbox, EditorField, EditorPanel, LoadErrorState, Notice, type NoticeMessage } from "@/features/dev/components";
import { languageLabel } from "../glossary/glossaryModel";
import { fetchCredit, saveCredit, type CreditSetting as Credit } from "./proofreadingModel";

export function CreditSetting() {
  const id = useId();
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
      setNotice({ tone: "success", message: credit.displayName ? `Saved. Pages and About credit you as "${credit.displayName}" for each language a translator accepted your work in.` : "Credit is off. Reviewed pages and the About pages drop your name on their next render." });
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
          Off unless you turn it on. When on, the name you type here, and nothing else, appears in the translation contributors on each language&apos;s About page, and on pages every paragraph of which is reviewed, when you approved one of them. It appears for a language only once you approved a paragraph in it or a translator accepted one of your suggestions. Your username and email are never shown, and translators see this name, or "a proofreader", on your suggestions.
        </p>
      </div>
      <EditorCheckbox label="Credit me publicly" checked={enabled} disabled={saved === null || busy} onChange={(event) => setEnabled(event.target.checked)} />
      {enabled ? (
        <EditorField label="Display name" htmlFor={`${id}-name`} description="2 to 60 characters. Letters, digits, spaces and simple punctuation; no email, links or domain names, nothing that suggests dose.wiki staff, and not a lookalike of another contributor's name.">
          <Input id={`${id}-name`} inputSize="sm" value={name} maxLength={60} onChange={(event) => setName(event.target.value)} />
        </EditorField>
      ) : null}
      {saved?.locales.length ? <p className="theme-text-faint text-xs">Credited for: {saved.locales.map(languageLabel).join(", ")}</p> : null}
      {notice ? <Notice tone={notice.tone} placement="inline" message={notice.message} /> : null}
      <Button type="button" variant="accent" size="sm" disabled={!changed || busy || (enabled && name.trim().length < 2)} onClick={() => void save()}>{busy ? "Saving" : "Save credit setting"}</Button>
    </EditorPanel>
  );
}
