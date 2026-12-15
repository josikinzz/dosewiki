"use client";

import { memo, useEffect, useLayoutEffect, useRef, useState, type ReactNode, useEffectEvent } from "react";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/common/Icon";
import { Textarea } from "@/components/ui/textarea";
import { useT, type Translate } from "@/i18n/client";
import { ARTICLE_EDITOR_SECTIONS, ARTICLE_SECTION_LABELS, type ArticleEditorSection } from "../articleSections";
import { changedFields, type SuggestionField, type SuggestionSource } from "./suggestion";
import { SuggestionReview } from "./SuggestionReview";
import frame from "../InlineField.module.css";
import styles from "./ReaderSession.module.css";

const sections: Record<string, ArticleEditorSection[]> = {
  introduction: ["summary", "identification", "classification"],
  "dosage-duration": ["dosage"],
  "subjective-effects": ["subjective_effects", "comparisons"],
  "reagent-testing": ["reagent_testing"],
  pharmacology: ["pharmacology"],
  interactions: ["interactions"],
  tolerance: ["tolerance"],
  "harm-potential": ["harm_potential"],
  "history-culture": ["history_culture"],
  legality: ["legality"],
  sources: ["references"],
};

const Options = memo(function Options({ fields }: { fields: SuggestionField[] }) {
  const t = useT();
  return fields.map(({ path, label }) => <option key={path} value={path}>{t(label)}</option>);
});

function Picker({ label, value, selected, children, onChange, icon }: {
  label: string;
  value: string;
  selected: string;
  children: ReactNode;
  onChange: (value: string) => void;
  icon?: string;
}) {
  return <label className={styles.picker}>
    {icon && <Icon icon={icon} size={16} />}
    <span>{selected}</span>
    <Icon icon="lucide:chevron-down" size={15} />
    <select aria-label={label} value={value} onChange={(event) => onChange(event.target.value)}>
      {children}
    </select>
  </label>;
}

type Panel = "review" | "discard" | "sent" | null;

interface SessionState {
  active: SuggestionField;
  bySection: Map<string, SuggestionField[]>;
  drafts: ReadonlyMap<string, string>;
  panel: Panel;
  sending: boolean;
  note: string;
  url: string;
}

function initialDraft(source: SuggestionSource): SessionState {
  const bySection = new Map<string, SuggestionField[]>();
  for (const field of source.fields) {
    if (!bySection.has(field.section)) bySection.set(field.section, []);
    bySection.get(field.section)!.push(field);
  }
  return {
    bySection,
    active: source.fields.find((field) => field.path === "summary") ?? source.fields[0],
    drafts: new Map(), panel: null, sending: false, note: "", url: "",
  };
}

function focusField() {
  const node = document.querySelector<HTMLTextAreaElement>("[data-editable-path] textarea");
  node?.focus({ preventScroll: true });
  node?.closest("[data-editable-path]")?.scrollIntoView?.({ block: "nearest", behavior: "instant" });
}

type Update = (patch: Partial<SessionState>) => void;

function SessionControls({ active, dirty, update, onExit, dock, children }: {
  active: string; dirty: boolean; update: Update; onExit: () => void; dock: ReactNode;
  children: (discard: () => void, close: () => void) => ReactNode;
}) {
  const [offscreen, setOffscreen] = useState(false);
  const exitLink = useRef<HTMLAnchorElement | null>(null);
  const discardPrompt = useEffectEvent(() => update({ panel: "discard" }));
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = true; };
    const guard = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const link = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>("a[href]") : null;
      if (!link || link.target === "_blank" || link.hasAttribute("download") || link === exitLink.current) return;
      if (link.origin === location.origin && link.pathname === location.pathname && link.search === location.search) return;
      event.preventDefault();
      event.stopPropagation();
      exitLink.current = link;
      discardPrompt();
    };
    window.addEventListener("beforeunload", warn);
    document.addEventListener("click", guard, true);
    return () => {
      window.removeEventListener("beforeunload", warn);
      document.removeEventListener("click", guard, true);
    };
  }, [dirty]);

  useLayoutEffect(() => {
    focusField();
    const element = document.querySelector("[data-editable-path]");
    if (!element || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(([entry]) => setOffscreen(!entry.isIntersecting), { rootMargin: "-110px 0px 0px" });
    observer.observe(element);
    return () => observer.disconnect();
  }, [active]);

  return <>
    {offscreen && dock}
    {children(() => {
      const link = exitLink.current;
      onExit();
      if (link) requestAnimationFrame(() => link.click());
    }, () => {
      exitLink.current = null;
      update({ panel: null });
    })}
  </>;
}

function hasUnsentWork(state: SessionState) {
  return state.panel !== "sent" && !!(state.drafts.size || state.note || state.url);
}

// A pending submission and its receipt belong to the same draft, even if
// the page is unmounted and restored before the request finishes.
export function createSession(source: SuggestionSource, remember: (dirty: boolean) => void) {
  let state = initialDraft(source);
  const listeners = new Set<() => void>();
  const patch: Update = (changes) => {
    state = { ...state, ...changes };
    remember(hasUnsentWork(state));
    listeners.forEach((notify) => notify());
  };
  return {
    subscribe(notify: () => void) {
      listeners.add(notify);
      return () => { listeners.delete(notify); };
    },
    snapshot: () => state,
    slots: (draft: SessionState, exit: () => void, t: Translate) => sessionSlots(source, draft, patch, exit, t),
  };
}

function sessionSlots(
  source: SuggestionSource, state: SessionState, patch: Update, onExit: () => void, t: Translate,
) {
  const { active, drafts, panel, note, url } = state;
  const changes = changedFields(source.fields, drafts);
  const hasChanges = changes.length > 0;
  const dirty = hasUnsentWork(state);
  const review = () => patch({ panel: "review" });
  const cancel = () => dirty ? patch({ panel: "discard" }) : onExit();
  function update(text: string) {
    const next = new Map(drafts);
    if (text === active.text) next.delete(active.path);
    else next.set(active.path, text);
    patch({ drafts: next });
  }
  const chooseField = (field: SuggestionField) => {
    patch({ active: field, panel: null });
    if (field.path === active.path) requestAnimationFrame(focusField);
  };
  const chooseSection = (section: string) => {
    const fields = state.bySection.get(section);
    if (!fields) return;
    chooseField(fields.find((field) => drafts.has(field.path)) ?? fields.find((field) => field.text) ?? fields[0]);
  };
  const reviewButton = <Button type="button" size="sm" variant="accent" onClick={review} disabled={!hasChanges}>
    {t("Review")}{" "}{hasChanges && <span className="tabular-nums">{changes.length}</span>}
    <Icon icon="lucide:arrow-right" size={16} />
  </Button>;
  const closeButton = <Button type="button" variant="ghost" size="sm" onClick={cancel}>
    <Icon icon="lucide:x" size={16} />{t("Cancel")}
  </Button>;
  const fields = state.bySection.get(active.section)!;
  const fieldName = t(active.label);
  const value = drafts.get(active.path) ?? active.text;
  const composer = (
    <div className={`${frame.field} ${styles.composer}`} data-editable-path={active.path}>
      <div className={frame.heading}>
        <div className={styles.fieldMenu}>
          <Picker label={t("Section")} value={active.section} icon="lucide:pencil-line" onChange={chooseSection}
            selected={t(ARTICLE_SECTION_LABELS[active.section])}>
            {ARTICLE_EDITOR_SECTIONS.map((key) => <option key={key} value={key}>{t(ARTICLE_SECTION_LABELS[key])}</option>)}
          </Picker>
          {fields.length > 1 && <Picker label={t("Field")} value={active.path}
            onChange={(path) => chooseField(fields.find((field) => field.path === path)!)}
            selected={fieldName}>
            <Options fields={fields} />
          </Picker>}
        </div>
        <Button type="button" variant="iconGhost" size="icon" aria-label={t("Reset")} title={t("Reset")}
          disabled={!drafts.has(active.path)} onClick={() => { update(active.text); focusField(); }}>
          <Icon icon="lucide:undo-2" size={16} />
        </Button>
      </div>
      <Textarea key={active.path} dir="auto" value={value}
        aria-label={t("Edit {{field}}", { field: fieldName })} aria-describedby="edit-help"
        placeholder={t("Write your suggested wording…")}
        rows={Math.min(12, Math.max(3, Math.ceil(value.length / 70)))}
        onChange={(event) => update(event.target.value)}
        onKeyDown={(event) => {
          if (event.nativeEvent.isComposing) return;
          if (event.key === "Escape") { event.preventDefault(); cancel(); }
          if (event.key === "Enter" && (event.metaKey || event.ctrlKey) && hasChanges) { event.preventDefault(); review(); }
        }}
      />
      <div className={frame.actions}>
        <span id="edit-help" className={frame.hint}>{t("Only you can see this draft. An editor reviews every submission.")}</span>
        {closeButton}{reviewButton}
      </div>
    </div>
  );
  const section = (id: string) => {
    const group = sections[id];
    if (!group) return null;
    if (group.includes(active.section)) {
      return composer;
    }
    const count = changes.filter((change) => group.includes(change.section)).length;
    return (
      <Button type="button" variant="ghost" size="sm" className={styles.jump}
        aria-label={t("Edit {{field}}", { field: t(ARTICLE_SECTION_LABELS[group[0]]) })}
        onClick={() => chooseSection(changes.find((change) => group.includes(change.section))?.section ?? group[0])}>
        <Icon icon="lucide:pencil-line" size={14} />
        {t("Edit")}
        {count > 0 && <span className="theme-accent-heading">{count}</span>}
      </Button>
    );
  };
  const dock = !panel && (
    <div className={styles.dock}>
      <Button type="button" variant="ghost" size="sm" onClick={focusField}>
        <Icon icon="lucide:pencil-line" size={16} />{t("Back to edit")}
      </Button>
      {reviewButton}
      <Button type="button" variant="iconGhost" size="icon" aria-label={t("Cancel")} onClick={cancel}>
        <Icon icon="lucide:x" size={16} />
      </Button>
    </div>
  );
  return {
    section,
    field: (path: string, value: ReactNode) => {
      const field = source.fields.find((candidate) => candidate.path === path);
      if (!field) return value;
      return (
        <button type="button" className={styles.target} aria-label={t("Edit {{field}}", { field: t(field.label) })}
          data-suggest-field={path} data-changed={drafts.has(path) || undefined}
          onMouseDown={(event) => event.preventDefault()} onClick={() => chooseField(field)}>
          {value}<Icon icon="lucide:pencil-line" size={12} />
        </button>
      );
    },
    action: <span className="theme-accent-heading inline-flex items-center gap-2 py-1 text-sm">
      <Icon icon="lucide:pencil-line" size={16} />{t("Editing")}
    </span>,
    controls: (
      <SessionControls active={active.path} dirty={dirty} update={patch} onExit={onExit} dock={dock}>
        {(discard, close) => panel && (
          <SuggestionReview source={source} changes={changes} panel={panel}
            note={note} setNote={(note) => patch({ note })} url={url} setUrl={(url) => patch({ url })}
            onClose={panel === "sent" ? onExit : close} onSent={() => patch({ panel: "sent" })}
            onEdit={chooseField} onDiscard={discard} onReturnFocus={focusField}
            sending={state.sending} setSending={(sending) => patch({ sending })} />
        )}
      </SessionControls>
    ),
  };
}
