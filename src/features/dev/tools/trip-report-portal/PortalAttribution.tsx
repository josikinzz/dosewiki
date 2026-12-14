import { useId, useMemo } from "react";
import { EditorField } from "@/features/dev/components";
import { SearchablePicker } from "@/features/dev/components/SearchablePicker";
import type { PortalContributorOption } from "./tripReportPortalModel";

export type AttributionChoice = { profileKey: string; confirmAuthorNameClaim: boolean };

export function matchingContributor(
  byline: string,
  contributors: readonly PortalContributorOption[],
  claim: { name: string; key: string } | null,
) {
  // The server can also match aliases that the portal index does not include.
  if (claim?.name === byline) {
    return contributors.find((profile) => profile.key === claim.key) ?? { key: claim.key, displayName: claim.key };
  }
  const name = byline.trim().toLowerCase();
  return name ? contributors.find((profile) => profile.displayName.trim().toLowerCase() === name) ?? null : null;
}

export function needsAttributionChoice(match: PortalContributorOption | null, choice: AttributionChoice) {
  return !!match && choice.profileKey !== match.key && !choice.confirmAuthorNameClaim;
}

export function PortalAttribution({
  byline,
  match,
  contributors,
  value,
  disabled,
  onChange,
}: {
  byline: string;
  match: PortalContributorOption | null;
  contributors: readonly PortalContributorOption[];
  value: AttributionChoice;
  disabled: boolean;
  onChange: (choice: AttributionChoice) => void;
}) {
  const group = useId();
  const options = useMemo(() => {
    const profiles = new Map(contributors.map(({ key, displayName }) => [key, { value: key, label: displayName, hint: key }]));
    return [...profiles.values()];
  }, [contributors]);
  const other = value.profileKey && value.profileKey !== match?.key
    ? options.find((option) => option.value === value.profileKey)
    : null;

  function choice(label: string, profileKey: string, confirmAuthorNameClaim: boolean) {
    return (
      <label className="theme-text-secondary flex min-h-8 items-center gap-2 text-sm [@media(pointer:coarse)]:min-h-11">
        <input
          type="radio"
          name={group}
          className="theme-focus-ring size-4 shrink-0"
          disabled={disabled}
          checked={value.profileKey === profileKey && value.confirmAuthorNameClaim === confirmAuthorNameClaim}
          onChange={() => onChange({ profileKey, confirmAuthorNameClaim })}
        />
        <span className="wrap-anywhere">{label}</span>
      </label>
    );
  }

  return (
    <div className="min-w-0 space-y-3">
      {match ? (
        <fieldset className="min-w-0">
          <legend className="theme-text-primary mb-1 text-sm font-medium wrap-anywhere">
            The byline “{byline}” matches a contributor. Choose how to credit it.
          </legend>
          {choice(`Link to ${match.displayName}`, match.key, false)}
          {choice("Keep the byline unlinked", "", true)}
          {other ? choice(`Link to ${other.label} instead`, other.value, true) : null}
        </fieldset>
      ) : null}
      <EditorField
        label="Contributor profile"
        description={match
          ? "To credit someone else, pick their profile and confirm the link above."
          : "Optional. Leave empty to show the byline without a profile link."}
      >
        {({ id }) => (
          <div className="max-w-sm">
            <SearchablePicker
              id={id}
              ariaLabel="Contributor profile"
              options={options}
              value={value.profileKey || null}
              placeholder="No contributor profile"
              emptyText="No contributor matches."
              disabled={disabled}
              onChange={(next) => onChange({ profileKey: next ?? "", confirmAuthorNameClaim: false })}
            />
          </div>
        )}
      </EditorField>
    </div>
  );
}
