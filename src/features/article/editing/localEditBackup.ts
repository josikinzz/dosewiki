"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { SubstanceArticle } from "@/schema";

export const LOCAL_EDIT_BACKUP_PREFIX = "dosewiki:article-local-edits:";
export const LOCAL_EDIT_BACKUP_DELAY_MS = 300;

export type LocalEditBackup = {
  slug: string;
  owner: string | null;
  baseHash: string;
  savedAt: string;
  article: SubstanceArticle;
};

function storage(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.sessionStorage;
  } catch {
    return null;
  }
}

export function readLocalEditBackup(slug: string): LocalEditBackup | null {
  try {
    const raw = storage()?.getItem(LOCAL_EDIT_BACKUP_PREFIX + slug);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<LocalEditBackup> | null;
    if (!parsed || parsed.slug !== slug || typeof parsed.baseHash !== "string" || !parsed.article || typeof parsed.article !== "object") return null;
    return { slug, owner: parsed.owner ?? null, baseHash: parsed.baseHash, savedAt: String(parsed.savedAt ?? ""), article: parsed.article };
  } catch {
    return null;
  }
}

export function writeLocalEditBackup(backup: LocalEditBackup): void {
  try {
    storage()?.setItem(LOCAL_EDIT_BACKUP_PREFIX + backup.slug, JSON.stringify(backup));
  } catch {
    return;
  }
}

export function clearLocalEditBackup(slug: string): void {
  try {
    storage()?.removeItem(LOCAL_EDIT_BACKUP_PREFIX + slug);
  } catch {
    return;
  }
}

export function restorableBackup(
  backup: LocalEditBackup | null,
  current: { slug: string; owner: string | null; baseHash: string | undefined; article: SubstanceArticle },
): LocalEditBackup | null {
  if (!backup || backup.slug !== current.slug || backup.owner !== current.owner) return null;
  if (!current.baseHash || backup.baseHash !== current.baseHash) return null;
  return JSON.stringify(backup.article) === JSON.stringify(current.article) ? null : backup;
}

type Phase = "checking" | "offered" | "settled";

export function useLocalEditBackup({ slug, owner, enabled, loaded, baseHash, dirty, article }: {
  slug: string;
  owner: string | null;
  enabled: boolean;
  loaded: boolean;
  baseHash: string | undefined;
  dirty: boolean;
  article: SubstanceArticle;
}) {
  const [phase, setPhase] = useState<Phase>("checking");
  const [offer, setOffer] = useState<LocalEditBackup | null>(null);
  const pending = useRef<LocalEditBackup | null>(null);

  useEffect(() => {
    if (!enabled || !loaded || phase !== "checking") return;
    const found = readLocalEditBackup(slug);
    const usable = restorableBackup(found, { slug, owner, baseHash, article });
    if (usable) {
      setOffer(usable);
      setPhase("offered");
      return;
    }
    if (found && found.owner === owner) clearLocalEditBackup(slug);
    setPhase("settled");
  }, [enabled, loaded, phase, slug, owner, baseHash, article]);

  useEffect(() => {
    if (!enabled || phase !== "settled") return;
    if (!dirty || !baseHash) {
      pending.current = null;
      clearLocalEditBackup(slug);
      return;
    }
    const backup = { slug, owner, baseHash, savedAt: new Date().toISOString(), article };
    pending.current = backup;
    const timer = window.setTimeout(() => {
      pending.current = null;
      writeLocalEditBackup(backup);
    }, LOCAL_EDIT_BACKUP_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [enabled, phase, dirty, slug, owner, baseHash, article]);

  useEffect(() => {
    const flush = () => {
      if (pending.current) writeLocalEditBackup(pending.current);
      pending.current = null;
    };
    window.addEventListener("pagehide", flush);
    return () => {
      window.removeEventListener("pagehide", flush);
      flush();
    };
  }, []);

  const take = useCallback(() => {
    const value = offer;
    setOffer(null);
    setPhase("settled");
    return value;
  }, [offer]);
  const dismiss = useCallback(() => {
    clearLocalEditBackup(slug);
    setOffer(null);
    setPhase("settled");
  }, [slug]);

  return { offer, take, dismiss };
}
