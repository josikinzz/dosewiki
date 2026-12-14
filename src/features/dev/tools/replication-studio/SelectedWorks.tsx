import type { StudioRow } from "./replicationStudioModel";

const STATE_LABELS = {
  published: "Published",
  unpublished: "Unpublished",
  "duplicate-suppressed": "Suppressed duplicate",
};

export function publicationSummary(rows: readonly StudioRow[]) {
  const counts = { published: 0, unpublished: 0, "duplicate-suppressed": 0 };
  for (const row of rows) counts[row.publication_state ?? "published"] += 1;
  const { published, unpublished, "duplicate-suppressed": suppressed } = counts;
  return [
    published && `${published} published ${published === 1 ? "work updates" : "works update"} immediately.`,
    unpublished && `${unpublished} ${unpublished === 1 ? "stays" : "stay"} unpublished.`,
    suppressed && `${suppressed} ${suppressed === 1 ? "duplicate stays" : "duplicates stay"} suppressed.`,
  ].filter(Boolean).join(" ");
}

export function SelectedWorks({
  rows,
  hiddenIds,
}: {
  rows: readonly StudioRow[];
  hiddenIds: ReadonlySet<string>;
}) {
  return (
    <div
      role="region"
      aria-label="Selected works"
      tabIndex={0}
      className="theme-focus-ring max-h-48 overflow-y-auto"
    >
      <ul className="divide-y divide-dose-border text-sm wrap-anywhere">
        {rows.map((row) => (
          <li key={row.id} className="py-1.5">
            <span className="theme-text-primary block">{row.title || row.slug}</span>
            <span className="theme-text-secondary text-xs">
              {row.title && row.title !== row.slug ? `${row.slug} · ` : null}
              {STATE_LABELS[row.publication_state ?? "published"]}
              {hiddenIds.has(row.id) ? " · Hidden by filters" : null}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
