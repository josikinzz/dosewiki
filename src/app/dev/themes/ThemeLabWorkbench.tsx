"use client";

import { useEffect, useRef, useState } from "react";
import { EditorBackLink } from "@/features/dev/components/EditorBackLink";
import { Icon } from "@/components/common/Icon";
import { Alert, Button, Input, Surface } from "@/components/ui";
import { useTheme } from "@/context/ThemeContext";
import { setThemeLabOpen, useThemeLabOpen, useThemeLabTheme } from "@/features/theme-lab/themeLabStore";
import { schemeNames, styleNames } from "@/features/theme-lab/useOverrideChanges";
import { measureContrast } from "./contrast";

const samples = [
  ["Heading on canvas", "heading"],
  ["Text on canvas", "canvas"],
  ["Text on panel", "panel"],
  ["Secondary text", "secondary"],
  ["Field text", "field"],
  ["Field border on panel", "field", true],
  ["Selected action", "action"],
  ["Warning text", "warning"],
] as const;

type Reading = ReturnType<typeof measureContrast> & { name: string };

export function ThemeLabWorkbench() {
  const open = useThemeLabOpen();
  const theme = useTheme();
  const { editsByLook, storageOk } = useThemeLabTheme();
  const reopenRef = useRef<HTMLButtonElement>(null);
  const wasOpen = useRef(false);
  const canvasRef = useRef<HTMLDivElement>(null);
  const [readings, setReadings] = useState<Reading[]>([]);
  const [warning, setWarning] = useState(true);

  useEffect(() => {
    void Promise.allSettled([
      import("@/features/theme-lab/ThemeLabRuntimeMount"),
      import("@/features/theme-lab/ThemeLab"),
    ]);
    setThemeLabOpen(true);
  }, []);

  useEffect(() => {
    if (wasOpen.current && !open) reopenRef.current?.focus();
    wasOpen.current = open;
  }, [open]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let frame: number;
    function measure() {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        setReadings(
          samples.flatMap(([name, key, boundary]) => {
            const node = canvas?.querySelector<HTMLElement>(`[data-sample="${key}"]`);
            return node ? [{ name, ...measureContrast(node, boundary) }] : [];
          }),
        );
      });
    }
    measure();
    // Appearance changes can paint later than the context update while a scheme loads.
    const observer = new MutationObserver(measure);
    observer.observe(document.documentElement, { attributes: true });
    canvas.addEventListener("transitionend", measure);
    window.addEventListener("resize", measure);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      canvas.removeEventListener("transitionend", measure);
      window.removeEventListener("resize", measure);
    };
  }, [theme, editsByLook, warning]);

  return (
    <div
      ref={canvasRef}
      className={`min-h-screen bg-dose-body text-dose-text ${open ? "max-lg:pb-[var(--pl-sheet-height)]" : ""}`}
    >
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-5 px-4 py-5 sm:px-8">
        <header className="flex flex-col gap-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <EditorBackLink />
            {!open && (
              <Button
                ref={reopenRef}
                type="button"
                variant="accent"
                aria-haspopup="dialog"
                aria-controls="theme-lab-panel"
                onClick={() => setThemeLabOpen(true, reopenRef.current)}
              >
                <Icon icon="lucide:palette" size={16} />
                Open Theme Lab
              </Button>
            )}
          </div>
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h1 data-sample="heading" className="font-display text-2xl font-semibold text-dose-text">
              Theme Lab
            </h1>
            <p className="text-sm font-medium">
              {styleNames[theme.visualStyle]} · {theme.colorSchemePreference === "system" && "System → "}
              {schemeNames[theme.colorScheme]}
            </p>
          </div>
          <p data-sample="canvas" className="text-sm">
            {storageOk
              ? "Your palette is saved in this browser. Only you see these changes."
              : "This browser is blocking storage. Copy your overrides before leaving."}
          </p>
        </header>

        <Surface
          variant="none"
          padding="sm"
          className="grid gap-3 border-dose-border bg-[var(--theme-panel-base)]"
        >
          <div>
            <h2 data-sample="panel" className="font-semibold">
              Live preview
            </h2>
            <p data-sample="secondary" className="text-sm text-dose-text-secondary">
              Pick a swatch or use the eyedropper to edit a color on this page.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Input
              className="min-w-0 flex-1 basis-48"
              data-sample="field"
              aria-label="Sample field"
              defaultValue="Sample field text"
            />
            <Button
              variant="ghost"
              className="theme-selected-control border"
              aria-pressed={warning}
              data-state={warning ? "active" : "inactive"}
              data-sample={warning ? "action" : undefined}
              onClick={() => setWarning(!warning)}
            >
              <Icon icon={warning ? "lucide:check" : "lucide:plus"} size={16} />
              Show warning
            </Button>
          </div>
          {warning && (
            <Alert variant="warning" data-sample="warning" className="p-3 text-sm">
              <Icon icon="lucide:triangle-alert" size={16} />
              <span>Check that warnings are easy to read in both Dark and Light.</span>
            </Alert>
          )}
        </Surface>

        <section aria-labelledby="contrast-heading">
          <h2 id="contrast-heading" className="mb-2 text-lg font-semibold">
            Contrast checks
          </h2>
          <dl className="divide-y divide-dose-border text-sm">
            {readings.map(({ name, result, threshold }) => (
              <div
                key={name}
                className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 py-1.5"
              >
                <dt>{name}</dt>
                <dd className="flex flex-wrap items-baseline gap-x-3 tabular-nums">
                  {result ? (
                    <>
                      <code className="text-xs">
                        {result.front} on {result.back}
                      </code>
                      <span>
                        {result.ratio.toFixed(2)}:1 / {threshold}:1
                      </span>
                      <strong
                        className={
                          result.pass
                            ? "text-[var(--theme-success-text)]"
                            : "text-[var(--theme-danger-text)]"
                        }
                      >
                        {result.pass ? "Pass" : "Fail"}
                      </strong>
                    </>
                  ) : (
                    <span>Indeterminate · check visually against {threshold}:1</span>
                  )}
                </dd>
              </div>
            ))}
          </dl>
          <p className="mt-2 text-xs text-dose-text-secondary">
            Minimum contrast is 4.5:1 for regular text and 3:1 for large text and control borders.
            Gradients and unknown backgrounds need a visual check.
          </p>
        </section>

        <div className="space-y-2 text-sm text-dose-text-secondary">
          <p>
            <strong>Copy token overrides</strong> includes the current style’s Dark and Light edits. To
            match the preview, set Surface, Accent, font and scheme separately. Those preferences stay
            local.
          </p>
          <details>
            <summary className="theme-focus-ring cursor-pointer py-2 font-medium text-dose-text">
              How CSS overrides work
            </summary>
            <p>
              The lab overrides CSS custom properties for Vivid, Clinical and Wiki in this browser. It leaves
              the site’s stylesheets untouched. To reuse the JSON, switch to the matching style and open
              Advanced. Applying it replaces the overrides for each included scheme.
            </p>
          </details>
        </div>
      </div>
    </div>
  );
}
