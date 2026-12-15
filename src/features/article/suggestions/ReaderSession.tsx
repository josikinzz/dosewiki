"use client";

import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/common/Icon";
import { buildFieldPath } from "@/data/schema/fieldPath";
import { useT } from "@/i18n/client";
import { sections, useEditedSections } from "../useEditedSections";
import { ARTICLE_SECTION_LABELS } from "../articleSections";
import { changedFields, type SuggestionField, type SuggestionSource } from "./suggestion";
import { SuggestionReview } from "./SuggestionReview";
import { createDraft, hasUnsentWork, type ReaderDraft } from "./draft";
import { visibleTargets, focusField, ReaderField } from "./ReaderField";
import styles from "./ReaderSession.module.css";

function SectionEdits({ fields, store }: { fields: SuggestionField[]; store: ReaderDraft }) {
  const t = useT();
  const [more, setMore] = useState<SuggestionField[] | null>(null);
  const activeExtra = useSyncExternalStore(store.subscribe, () => {
    const active = store.snapshot().active;
    return active?.extra ? fields.find(({ path }) => path === active.path) : undefined;
  });
  const missing = fields.filter(({ path, text }) => (path === "title" || path === "summary") && !text);
  const additions = fields.filter(({ path }) => path.endsWith(".addition"));
  const candidates = fields.filter(({ path }) => !path.endsWith(".addition"));
  const extraFields = more ?? [];
  const shown = activeExtra && !extraFields.includes(activeExtra) ? [activeExtra, ...extraFields] : extraFields;
  return <div className={styles.section}>
    {missing.map((field) => <ReaderField key={field.path} store={store} field={field} as="div">
      {field.path === "summary" ? t("Add a summary") : t("Add a title")}
    </ReaderField>)}
    {additions.map((field, index) => (
      <ReaderField key={field.path} store={store} field={{ ...field, label: ARTICLE_SECTION_LABELS[field.section] }}>
        <Icon icon="lucide:plus" size={15} />
        {index ? t(ARTICLE_SECTION_LABELS[field.section]) : t("Add information")}
      </ReaderField>
    ))}
    {candidates.length > 0 && <button type="button" className={styles.more} aria-expanded={!!more}
      onClick={() => {
        if (more) return setMore(null);
        const targets = visibleTargets();
        setMore(candidates.filter(({ path }) => !targets.has(path)));
      }}>
      {t("More fields")}<Icon icon={more ? "lucide:chevron-up" : "lucide:chevron-down"} size={14} />
    </button>}
    {more?.length === 0 && <p className="theme-text-muted w-full text-sm">{t("Click the text above to edit it.")}</p>}
    {shown.map((field) => <div key={field.path} className={styles.extra}>
      <span className="theme-text-muted text-xs">{t(field.label)}</span>
      <ReaderField store={store} field={field} extra as="div">
        {field.text || t("Add information")}
      </ReaderField>
    </div>)}
  </div>;
}

function SessionControls({ source, store, onExit }: { source: SuggestionSource; store: ReaderDraft; onExit: () => void }) {
  const t = useT();
  const state = useSyncExternalStore(store.subscribe, store.snapshot);
  const { panel, note, url, sending, drafts, active, drawer } = state;
  const { patch } = store;
  const dirty = hasUnsentWork(state);
  const bar = useRef<HTMLDivElement>(null);
  const exitLink = useRef<HTMLAnchorElement | null>(null);
  const changes = changedFields(source.fields, new Map(Array.from(drafts, ([path, value]) => [path, value.text])));
  const count = changes.length;
  const invalid = Array.from(drafts).find(([, value]) => value.invalid)?.[0];
  const currentChanged = active && active.before.get(active.path)?.text !== drafts.get(active.path)?.text;
  const canUndo = !!(state.past.length || currentChanged);
  const canRedo = !!state.future.length && !currentChanged;
  const chooseField = (field: SuggestionField) => {
    const target = visibleTargets().get(field.path);
    const current = store.snapshot().active;
    store.open(field.path, current?.path === field.path ? current.extra : !target || !!target.dataset.extra);
    requestAnimationFrame(focusField);
  };

  useLayoutEffect(() => {
    const element = bar.current!;
    const scope = element.parentElement!;
    const header = document.querySelector(".app-header");
    const strip = scope.querySelector(".theme-toc-strip-shell");
    scope.classList.add("theme-article-editor-scope");
    const measure = () => {
      scope.style.setProperty("--article-editor-top", (header?.getBoundingClientRect().height ?? 0) + "px");
      scope.style.setProperty("--article-editor-bar-height", element.getBoundingClientRect().height + "px");
      scope.style.setProperty("--article-editor-toc-height", (strip?.getBoundingClientRect().height ?? 0) + "px");
    };
    measure();
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(measure);
    for (const node of [element, header, strip]) if (node) observer?.observe(node);
    if (!store.snapshot().active && !store.snapshot().panel) element.focus({ preventScroll: true });
    return () => {
      observer?.disconnect();
      scope.classList.remove("theme-article-editor-scope");
      for (const prop of ["top", "bar-height", "toc-height"]) scope.style.removeProperty("--article-editor-" + prop);
    };
  }, [store]);

  useEditedSections(bar, new Set(changes.map(({ section }) => section)));

  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => {
      if (hasUnsentWork(store.snapshot())) { event.preventDefault(); event.returnValue = true; }
    };
    function click(event: MouseEvent) {
      if (event.defaultPrevented || event.button || !(event.target instanceof Element)) return;
      const target = event.target;
      const snapshot = store.snapshot();
      if (snapshot.panel) return;
      const link = target.closest<HTMLAnchorElement>("a[href]");
      if (link && hasUnsentWork(snapshot) && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey &&
          link.target !== "_blank" && !link.hasAttribute("download") && link !== exitLink.current &&
          !(link.origin === location.origin && link.pathname === location.pathname && link.search === location.search)) {
        event.preventDefault();
        event.stopPropagation();
        exitLink.current = link;
        patch({ panel: "discard" });
        return;
      }
      // Wait for click rather than pointerdown so the destination can't move
      // under the pointer when the previous editor collapses.
      if (bar.current?.contains(target)) return;
      if (snapshot.drawer) patch({ drawer: false });
      if (!target.closest("[data-reader-input],[data-suggest-field]")) store.close();
    }
    function keys(event: KeyboardEvent) {
      if (store.snapshot().panel || event.defaultPrevented || event.isComposing) return;
      if (event.key === "Escape" && store.snapshot().drawer) {
        patch({ drawer: false });
        focusField();
        return;
      }
      if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== "z" ||
        (event.target instanceof Element && event.target.closest("textarea,input,[contenteditable]"))) return;
      event.preventDefault();
      if (event.shiftKey) store.redo();
      else store.undo();
    }
    window.addEventListener("beforeunload", warn);
    document.addEventListener("click", click, true);
    document.addEventListener("keydown", keys);
    return () => {
      window.removeEventListener("beforeunload", warn);
      document.removeEventListener("click", click, true);
      document.removeEventListener("keydown", keys);
    };
  }, [patch, store]);

  return <>
    <div ref={bar} tabIndex={-1} className={styles.bar} role="region" aria-label={t("Editing")}>
      <div className={styles.tools}>
        <button type="button" data-reader-drawer="" aria-expanded={drawer} aria-label={t("Your edits")}
          onClick={() => patch({ drawer: !drawer })} className={styles.toggle}>
          <Icon icon="lucide:pencil-line" size={17} /><span>{t("Editing")}</span>
          <Icon icon={drawer ? "lucide:chevron-up" : "lucide:chevron-down"} size={15} />
        </button>
        <span className={styles.guide}>{count ? t("Your edits are private until you submit them.") : t("Click any highlighted text to edit it.")}</span>
        <div className={styles.history}>
          <Button type="button" variant="iconGhost" size="icon" aria-label={t("Undo")} title={t("Undo")} disabled={!canUndo} onClick={store.undo}>
            <Icon icon="lucide:undo-2" size={17} />
          </Button>
          <Button type="button" variant="iconGhost" size="icon" aria-label={t("Redo")} title={t("Redo")} disabled={!canRedo} onClick={store.redo}>
            <Icon icon="lucide:redo-2" size={17} />
          </Button>
        </div>
        <Button type="button" variant="ghost" size="sm" className={styles.exit}
          onClick={() => dirty ? patch({ panel: "discard", drawer: false }) : onExit()}>{t("Exit")}</Button>
        <Button type="button" variant="accent" size="sm" className={styles.review} disabled={!count && !invalid}
          onClick={() => invalid ? chooseField(store.fields.get(invalid)!) : patch({ panel: "review", drawer: false })}>
          {invalid ? t("Check range") : !count ? t("Review") : count === 1 ? t("Review 1 edit") : t("Review {{count}} edits", { count })}
          <Icon icon="lucide:arrow-right" size={15} />
        </Button>
      </div>
      {drawer && <div className={styles.drawer}>
        <h2 className="font-semibold">{t("Your edits")}</h2>
        <p className="theme-text-muted my-2 text-sm">{t("Only you can see this draft. An editor reviews every submission.")}</p>
        {!count && <p>{t("Click any highlighted text to edit it.")}</p>}
        {changes.map((change) => <div key={change.path} className={styles.change}>
          <button type="button" onClick={() => chooseField(change)}>
            <span className="theme-accent-heading">{t(ARTICLE_SECTION_LABELS[change.section])}</span>
            {change.label !== ARTICLE_SECTION_LABELS[change.section] && " · " + t(change.label)}
            <span className="theme-text-secondary block truncate">{change.next || t("Remove this text")}</span>
          </button>
          <Button variant="ghost" size="sm" type="button" onClick={() => store.reset(change.path)}>{t("Undo")}</Button>
        </div>)}
      </div>}
    </div>
    {panel && <SuggestionReview source={source} changes={changes} panel={panel}
      note={note} setNote={(note) => patch({ note })} url={url} setUrl={(url) => patch({ url })}
      onClose={panel === "sent" ? onExit : () => { exitLink.current = null; patch({ panel: null }); }}
      onSent={() => patch({ panel: "sent" })} onEdit={chooseField}
      onDiscard={() => {
        const link = exitLink.current;
        onExit();
        if (link) requestAnimationFrame(() => link.click());
      }}
      onReturnFocus={focusField} sending={sending} setSending={(sending) => patch({ sending })} />}
  </>;
}

export function createSession(source: SuggestionSource, remember: (dirty: boolean) => void) {
  const store = createDraft(source, remember);
  // Citation order follows first use, which can differ from storage order.
  const references = new Map<string, SuggestionField[]>();
  for (const field of source.fields) {
    if (!field.referenceId) continue;
    const group = references.get(field.referenceId) ?? [];
    group.push(field);
    references.set(field.referenceId, group);
  }
  return {
    slots: (onExit: () => void) => ({
      action: null,
      // Resolve a row from its existing keys only in edit mode. Neither the
      // encoded path nor the underlying wording needs to travel with the badge.
      status(variant: "country" | "state" | "city", name: string, state?: string) {
        const parts = variant === "country" ? ["countries", name] : variant === "state"
          ? ["usStates", name] : state ? ["usStates", state, "cities", name] : null;
        if (!parts) return null;
        const field = store.fields.get(buildFieldPath("legality", ...parts, "status"));
        return field?.text ? <ReaderField store={store} field={field}>{field.text}</ReaderField> : null;
      },
      reference(id: string) {
        const fields = references.get(id);
        if (!fields?.some((field) => field.text)) return null;
        return fields.map((field) => field.text && (
          <ReaderField key={field.path} store={store} field={field} as="div">{field.text}</ReaderField>
        ));
      },
      section(id: string) {
        const group = sections[id];
        if (!group) return null;
        const fields = source.fields.filter(({ section }) => group.includes(section));
        return <SectionEdits fields={fields} store={store} />;
      },
      field(path: string, children: ReactNode, as?: "span" | "div") {
        const field = store.fields.get(path);
        return field ? <ReaderField store={store} field={field} as={as}>{children ?? field.text}</ReaderField> : children;
      },
      controls: <SessionControls store={store} source={source} onExit={onExit} />,
    }),
  };
}
