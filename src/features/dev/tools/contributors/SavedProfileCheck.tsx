import { useEffect, useState } from "react";

import { Notice } from "@/features/dev/components";
import { devFetch } from "../devFetch";
import type { EditorContributorProfile } from "./contributorsModel";

export function SavedProfileCheck({ profileKey }: { profileKey: string }) {
  const [profile, setProfile] = useState<EditorContributorProfile | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    void devFetch(`/api/dev/contributor-profile?key=${encodeURIComponent(profileKey)}`, {
      cache: "no-store",
      signal: controller.signal,
      messages: { network: "Could not reach the server.", failure: "Could not check the saved profile." },
    }).then(({ profile }) => {
      const saved = profile as EditorContributorProfile | undefined;
      if (saved?.key !== profileKey || typeof saved.displayName !== "string" || !Array.isArray(saved.links)) {
        throw new Error("Could not read the saved profile.");
      }
      if (!controller.signal.aborted) setProfile(saved);
    }).catch((reason: unknown) => {
      if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : "Could not check the saved profile.");
    });
    return () => controller.abort();
  }, [profileKey]);

  if (error) return <Notice tone="danger" message={error} />;
  if (!profile) return <Notice tone="loading" message="Checking the saved version…" />;
  if (!profile.updatedAt) return <Notice message="No save date is available for this profile." />;

  const fields = [
    ["Display name", profile.displayName],
    ["Credit title", profile.role],
    ["Picture", profile.avatarUrl || profile.storedAvatarUrl],
    ["Bio", profile.bio],
    ["Links", profile.links.map(({ label, url }) => `${label} · ${url}`).join("\n")],
    ["Aliases", profile.aliases?.join(", ")],
    ["Replications gallery", profile.exclude_from_gallery ? "Hidden" : "Shown"],
    ["Archival profile", profile.archival ? "On" : "Off"],
    ["Approved replicator", profile.approved_replicator ? "On" : "Off"],
    ["Editor’s note", profile.staffNote?.markdown],
    ["Attribution", profile.staffNote?.attribution],
  ];
  return (
    <div className="max-h-[50dvh] space-y-3 overflow-y-auto text-sm [overflow-wrap:anywhere]">
      <p className="theme-text-muted">Saved {new Date(profile.updatedAt).toLocaleString()}</p>
      <dl className="space-y-2">
        {fields.map(([label, value]) => (
          <div key={label}>
            <dt className="theme-text-secondary font-semibold">{label}</dt>
            <dd className="whitespace-pre-wrap">{value || "None"}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
