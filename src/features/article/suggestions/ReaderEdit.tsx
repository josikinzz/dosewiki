"use client";

import { createContext, useContext, useState, useSyncExternalStore, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/common/Icon";
import { useT, useUiLocale } from "@/i18n/client";
import type { createSession } from "./ReaderSession";

// Keep only unsent work in this tab across Next's Back/Forward page replacements.
// A document unload still warns the reader. No drafts go to browser storage.
type Session = ReturnType<typeof createSession>;
const unsent = new Map<string, Session>();
const idle = () => null;
const noSubscription = () => () => {};

type EditSlots = {
  action: ReactNode;
  section?: (name: string) => ReactNode;
  field?: (path: string, value: ReactNode) => ReactNode;
};

const Slots = createContext<EditSlots | null>(null);
export const useEditSlots = () => useContext(Slots);

export function EditAction() {
  return useEditSlots()?.action;
}

export function ReaderEdit({ slug, children }: { slug: string; children: ReactNode }) {
  const locale = useUiLocale();
  return <Edition key={locale + "/" + slug} slug={slug} locale={locale}>{children}</Edition>;
}

function Edition({ slug, locale, children }: { slug: string; locale: string; children: ReactNode }) {
  const t = useT();
  const key = locale + "/" + slug;
  const [state, setState] = useState<"idle" | "loading" | "error" | Session>(() => unsent.get(key) ?? "idle");
  const current = typeof state === "object" ? state : null;
  const draft = useSyncExternalStore(current?.subscribe ?? noSubscription, current?.snapshot ?? idle, idle);
  const start = async () => {
    setState("loading");
    try {
      const params = new URLSearchParams({ slug, locale });
      const [module, source] = await Promise.all([
        import("./ReaderSession"),
        fetch(`/api/article-feedback/fields?${params}`).then(async (response) => {
          if (!response.ok) throw new Error();
          return response.json();
        }),
      ]);
      if (source.slug !== slug || source.locale !== locale || !source.fields?.length) throw new Error();
      const editor = module.createSession(source, (dirty) => {
        if (dirty) unsent.set(key, editor);
        else unsent.delete(key);
      });
      setState(editor);
    } catch {
      setState("error");
    }
  };

  const exit = () => {
    unsent.delete(key);
    setState("idle");
    requestAnimationFrame(() => {
      const triggers = document.querySelectorAll<HTMLButtonElement>("[data-edit-article]");
      Array.from(triggers).find((button) => button.getClientRects().length)?.focus();
    });
  };
  // The article stays in place while its inline controls load. In particular,
  // opening a draft must not restart media or reset other interactive sections.
  const session = current && draft ? current.slots(draft, exit, t) : null;
  const action = (
    <Button data-edit-article type="button" variant="glass" size="pill" className="shrink-0 text-dose-accent-strong"
      disabled={state === "loading"} aria-busy={state === "loading"} onClick={start}>
      <Icon icon={state === "loading" ? "lucide:loader-circle" : "lucide:pencil-line"} size={16}
        className={state === "loading" ? "motion-safe:animate-spin" : undefined} />
      {state === "error" ? t("Retry") : t("Edit")}
    </Button>
  );
  return (
    <Slots.Provider value={session ?? { action }}>
      {state === "error" && <p role="alert" className="theme-danger-text text-center text-sm">{t("Could not open the editor. Try again.")}</p>}
      {children}
      {session?.controls}
    </Slots.Provider>
  );
}
