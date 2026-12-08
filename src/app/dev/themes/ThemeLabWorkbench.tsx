"use client";

import { EditorBackLink } from "@/features/dev/components";
import { useEffect, useRef } from "react";

import { Icon } from "@/components/common/Icon";
import { Button } from "@/components/ui";
import { Surface } from "@/components/ui/surface";
import { setThemeLabOpen, useThemeLabOpen } from "@/features/theme-lab/themeLabStore";

export function ThemeLabWorkbench() {
  const open = useThemeLabOpen();
  const reopenRef = useRef<HTMLButtonElement>(null);
  const wasOpen = useRef(false);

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

  return (
    <div className="min-h-screen bg-dose-body text-dose-text">
      <div className="mx-auto flex w-full max-w-[68ch] flex-col gap-8 px-4 py-10 sm:px-8">
        <header className="flex flex-col gap-3">
          <EditorBackLink className="self-start" />
          <h1 className="text-2xl font-semibold text-dose-text">Theme Lab</h1>
          <p className="text-sm text-dose-text-secondary">
            Recolor the site live (the Vivid palette, Clinical’s accent seeds or Wiki’s palette
            seeds) and save it to this browser.
          </p>
        </header>

        <Surface variant="subtle" padding="md" radius="lg" className="flex flex-col gap-3">
          <h2 className="text-xs font-semibold uppercase tracking-[0.16em] text-dose-text-muted">
            Scope
          </h2>
          <p className="text-sm text-dose-text-secondary">
            The lab edits custom properties, in whichever style you are wearing.{" "}
            <strong className="font-semibold text-dose-text">Vivid</strong>’s palette,{" "}
            <strong className="font-semibold text-dose-text">Clinical</strong>’s{" "}
            <code className="text-dose-accent-strong">--ei-*</code> accent seeds and{" "}
            <strong className="font-semibold text-dose-text">Wiki</strong>’s{" "}
            <code className="text-dose-accent-strong">--w-seed-*</code> palette seeds are all
            editable: what the lab injects out-specifies every stylesheet, the generated accent
            blocks included, so an edit lands on the page in front of you in any style.
          </p>
          <p className="text-sm text-dose-text-secondary">
            Clinical’s structure (its typography, geometry and selectors) stays authored in{" "}
            <code className="text-dose-accent-strong">src/styles/pro-theme.css</code>, and an
            accent’s shipped seeds in{" "}
            <code className="text-dose-accent-strong">src/theme/accents.ts</code>. The lab writes
            neither file; use Share → accent entry to copy a tuned accent back out. Wiki is authored
            whole in <code className="text-dose-accent-strong">src/styles/wiki-theme.css</code>.
          </p>
          <p className="text-sm text-dose-text-secondary">
            Day, night, Vivid, Clinical, Wiki and the accent all stay switchable while you work. The lab edits
            whichever combination you are looking at, and leaves your choice alone when you go.
          </p>
          <p className="text-sm text-dose-text-secondary">
            A saved palette lives in this browser and paints here, not on the public site.
          </p>
        </Surface>

        {open ? (
          <p className="text-sm text-dose-text-muted">
            The editor is docked to the right of this page, and to the bottom on a narrow screen.
          </p>
        ) : (
          <div>
            <Button
              ref={reopenRef}
              type="button"
              variant="accent"
              size="lg"
              aria-haspopup="dialog"
              aria-controls="theme-lab-panel"
              onClick={() => setThemeLabOpen(true, reopenRef.current)}
            >
              <Icon icon="lucide:palette" size={16} />
              Open Theme Lab
            </Button>
          </div>
        )}
      </div>

    </div>
  );
}
