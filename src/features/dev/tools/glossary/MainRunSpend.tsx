"use client";

import { useId, useState } from "react";

import type { MainRunSpendCheck } from "./glossaryModel";

const usd = (value: number | null) => value === null ? "unknown" : value < 1 ? `$${value.toFixed(3)}` : `$${value.toFixed(2)}`;

export function MainRunSpend({ check, onOverrideChange }: { check: MainRunSpendCheck; onOverrideChange: (override: boolean) => void }) {
  const [override, setOverride] = useState(false);
  const id = useId();
  const balance = check.balance;
  return (
    <div className="space-y-2 text-sm">
      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 tabular-nums">
        <dt className="theme-text-faint">Segments</dt>
        <dd>{check.segments.due.toLocaleString()} to translate of {check.segments.unique.toLocaleString()} distinct machine paragraphs</dd>
        <dt className="theme-text-faint">Estimate</dt>
        <dd>about {usd(check.estimateUsd)}</dd>
        <dt className="theme-text-faint">Balance</dt>
        <dd>{balance?.availableUsd != null ? `${usd(balance.availableUsd)} left (${balance.limitedBy})` : "could not be read"}</dd>
      </dl>
      <p className="theme-text-faint text-xs">
        {check.perSegment.prompt} prompt + {check.perSegment.completion} completion tokens per segment ({check.perSegment.source === "measured" ? "measured over the last 7 days" : "recorded default"}), at {check.model} list prices checked {check.pricesCheckedOn}. Each distinct paragraph counts once, because a paragraph repeated on several pages is translated once; Progress counts it on every page, so its total is higher. Approved paragraphs and paragraphs on locked pages that are not sent are not counted (counted from the {check.segments.countedFrom}). Retranslating every machine paragraph in scope would cost about {usd(check.everythingUsd)}.
      </p>
      {check.allowed ? null : (
        <div role="alert" className="theme-danger-surface theme-danger-text space-y-2 rounded-control border px-3 py-2">
          <p>Not queued unless you override: {check.reason}. The worker stops when credits run out and leaves pages queued, but a run that cannot finish wastes the spend on half a site.</p>
          <label htmlFor={id} className="flex items-start gap-2">
            <input
              id={id}
              type="checkbox"
              className="mt-0.5"
              checked={override}
              onChange={(event) => {
                setOverride(event.target.checked);
                onOverrideChange(event.target.checked);
              }}
            />
            <span>Queue anyway. I have checked the balance with the provider.</span>
          </label>
        </div>
      )}
    </div>
  );
}
