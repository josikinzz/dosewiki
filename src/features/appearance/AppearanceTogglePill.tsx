"use client";

import {
  useRef,
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
} from "react";

import { cn } from "@/lib/utils";

type AppearanceAxis = "color-scheme" | "visual-style" | "font";

type AppearanceToggleOption<Value extends string> = {
  value: Value;
  label: string;
  icon?: ReactNode;
  labelClassName?: string;
};

interface AppearanceTogglePillProps<Value extends string> {
  axis: AppearanceAxis;
  label: string;
  value: Value;
  options: readonly AppearanceToggleOption<Value>[];
  onChange: (value: Value) => void;
}

export function AppearanceTogglePill<Value extends string>({
  axis,
  label,
  value,
  options,
  onChange,
}: AppearanceTogglePillProps<Value>) {
  const optionRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const selectedIndex = Math.max(
    0,
    options.findIndex((option) => option.value === value),
  );

  const select = (index: number, moveFocus: boolean) => {
    const option = options[index];
    if (option == null) return;
    if (option.value !== value) onChange(option.value);
    if (moveFocus) optionRefs.current[index]?.focus();
  };

  const activate = (index: number) => {
    const option = options[index];
    if (option == null) return;
    const nextIndex =
      option.value === value && options.length === 2 ? (index + 1) % options.length : index;
    select(nextIndex, false);
  };

  const handleKeyDown = (event: ReactKeyboardEvent<HTMLButtonElement>) => {
    let next = -1;

    switch (event.key) {
      case "ArrowRight":
      case "ArrowDown":
        next = (selectedIndex + 1) % options.length;
        break;
      case "ArrowLeft":
      case "ArrowUp":
        next = (selectedIndex - 1 + options.length) % options.length;
        break;
      case "Home":
        next = 0;
        break;
      case "End":
        next = options.length - 1;
        break;
      default:
        return;
    }

    event.preventDefault();
    select(next, true);
  };

  return (
    <div
      role="radiogroup"
      aria-label={label}
      data-appearance-axis={axis}
      data-appearance-value={value}
      className="theme-toggle-pill relative grid h-11 min-w-0 items-center rounded-full px-1 transition-[border-color,background-color] duration-[180ms] motion-reduce:transition-none [@media(pointer:coarse)]:h-13"
      style={
        {
          gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))`,
        } as CSSProperties
      }
    >
      <span
        aria-hidden="true"
        className="theme-toggle-thumb pointer-events-none absolute inset-y-1 left-1 rounded-full border transition-transform duration-[240ms] ease-[cubic-bezier(0.25,1,0.5,1)] motion-reduce:transition-none"
        style={{
          width: `calc((100% - 0.5rem) / ${options.length})`,
          transform: `translateX(${selectedIndex * 100}%)`,
        }}
      />
      {options.map((option, index) => {
        const checked = option.value === value;
        return (
          <button
            key={option.value}
            ref={(element) => {
              optionRefs.current[index] = element;
            }}
            type="button"
            role="radio"
            aria-checked={checked}
            tabIndex={checked ? 0 : -1}
            onClick={() => activate(index)}
            onKeyDown={handleKeyDown}
            className={cn(
              "theme-focus-ring relative z-10 inline-flex h-9 min-w-0 items-center justify-center gap-1 rounded-full px-1 text-xs font-semibold whitespace-nowrap transition-colors duration-[180ms] motion-reduce:transition-none [@media(pointer:coarse)]:h-11",
              checked ? "theme-toggle-icon-accent" : "theme-toggle-icon-muted",
            )}
          >
            {option.icon != null ? (
              <span aria-hidden="true" className="shrink-0">
                {option.icon}
              </span>
            ) : null}
            <span className={cn("truncate", option.labelClassName)}>{option.label}</span>
          </button>
        );
      })}
    </div>
  );
}
