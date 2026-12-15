"use client";

import type { KeyboardEventHandler } from "react";
import { rangeDecimal } from "@/data/schema/rangeDecimal";
import { useT } from "@/i18n/client";
import frame from "./InlineField.module.css";

export interface RangeInput {
  min: string;
  max: string;
  unit: string;
}

export function rangeInput(value: { min?: number | null; max?: number | null; unit?: string }): RangeInput {
  return { min: rangeDecimal(value.min), max: rangeDecimal(value.max), unit: value.unit ?? "" };
}

export function rangeText({ min, max, unit }: RangeInput) {
  const bounds = min && max ? (min === max ? min : min + "-" + max) : min ? min + "+" : max ? "<" + max : "";
  return (bounds + " " + unit).trim();
}

export function invalidRange({ min, max, unit }: RangeInput) {
  const valid = (bound: string) => !bound || (/^\d+(?:\.\d+)?$/.test(bound) && Number.isFinite(Number(bound)));
  return (!min && !max) || !valid(min) || !valid(max) || !!(min && max && Number(min) > Number(max)) ||
    !unit.trim() || /^[\d+<>.-]/.test(unit.trim());
}

export function RangeInputs({ value, onChange, disabled, invalid, onKeyDown }: {
  value: RangeInput;
  onChange: (value: RangeInput) => void;
  disabled?: boolean;
  invalid?: boolean;
  onKeyDown?: KeyboardEventHandler<HTMLInputElement>;
}) {
  const t = useT();
  return <>
    <span className={frame.range}>
      {(["min", "max", "unit"] as const).map((key) => (
        <label key={key}>
          {key === "min" ? t("Minimum") : key === "max" ? t("Maximum") : t("Unit")}
          <input onKeyDown={onKeyDown} value={value[key]} disabled={disabled} dir="ltr" aria-invalid={invalid || undefined}
            maxLength={key === "unit" ? 32 : 24} inputMode={key === "unit" ? "text" : "decimal"}
            onChange={(event) => onChange({ ...value, [key]: event.target.value })} />
        </label>
      ))}
    </span>
    {invalid && <span role="alert" className="theme-danger-text mt-2 block text-xs">{t("Enter a unit and at least one number. The maximum must be at least the minimum.")}</span>}
  </>;
}
