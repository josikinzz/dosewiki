"use client";

import { useLayoutEffect, useRef, useSyncExternalStore, type ReactNode } from "react";
import { Icon } from "@/components/common/Icon";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { useT } from "@/i18n/client";
import { clickedCaret } from "../clickedCaret";
import { invalidRange, rangeInput, RangeInputs, rangeText } from "../RangeInputs";
import type { SuggestionField } from "./suggestion";
import type { ReaderDraft } from "./draft";
import frame from "../InlineField.module.css";
import styles from "./ReaderSession.module.css";

export function focusField() {
  const field = document.querySelector<HTMLElement>("[data-reader-input]");
  const control = field?.querySelector<HTMLElement>("textarea, input");
  control?.focus({ preventScroll: true });
  const rect = field?.getBoundingClientRect();
  if (rect && (rect.top < 175 || rect.bottom > window.innerHeight - 24)) {
    field?.scrollIntoView?.({ block: "start", behavior: "instant" });
  }
  if (!control) document.querySelector<HTMLElement>("[data-reader-drawer]")?.focus({ preventScroll: true });
}

export function visibleTargets() {
  const nodes = document.querySelectorAll<HTMLElement>("[data-suggest-field]");
  const targets = new Map<string, HTMLElement>();
  for (const node of nodes) {
    if (node.closest("[hidden], [inert], [aria-hidden=true]")) continue;
    if (!node.getClientRects().length && document.body.getClientRects().length) continue;
    targets.set(node.dataset.suggestField!, node);
  }
  return targets;
}

export function ReaderField({ store, field, children, as: Wrapper = "span", extra = false }: {
  store: ReaderDraft;
  field: SuggestionField;
  children: ReactNode;
  as?: "span" | "div";
  extra?: boolean;
}) {
  const t = useT();
  const { path, label, range } = field;
  const editLabel = t("Edit {{field}}", { field: t(label) });
  const draft = useSyncExternalStore(store.subscribe, () => store.snapshot().drafts.get(path));
  const editing = useSyncExternalStore(store.subscribe, () => {
    const active = store.snapshot().active;
    return active?.path === path && active.extra === extra;
  });
  const caret = useRef<number | null>(null);
  const area = useRef<HTMLTextAreaElement>(null);
  const text = draft?.text ?? field.text;
  useLayoutEffect(() => {
    if (!editing) return;
    focusField();
    const at = caret.current ?? area.current?.value.length;
    if (at !== undefined) area.current?.setSelectionRange(at, at);
    caret.current = null;
  }, [editing]);
  useLayoutEffect(() => {
    const node = area.current;
    if (!node || window.CSS?.supports?.("field-sizing", "content")) return;
    node.style.height = "auto";
    node.style.height = node.scrollHeight + 2 + "px";
  }, [text, editing]);

  const removal = range && draft?.text === "" && !draft.invalid;
  const close = (cancel = false) => {
    store.close(cancel);
    requestAnimationFrame(() => {
      const target = visibleTargets().get(path);
      if (target) target.focus({ preventScroll: true });
      else document.querySelector<HTMLElement>("[data-reader-drawer]")?.focus({ preventScroll: true });
    });
  };
  if (editing) {
    return <Wrapper data-reader-input="" data-editable-path={path} className={frame.field}
      role="group" aria-label={t(label)}
      onKeyDown={(event) => {
        if (event.nativeEvent.isComposing) return;
        if (event.key === "Escape") {
          event.stopPropagation();
          event.preventDefault();
          close(true);
        } else if (event.key === "Enter" && (event.ctrlKey || event.metaKey) && !draft?.invalid) {
          event.preventDefault();
          close();
        }
      }}>
      <span className={frame.heading}><Icon icon="lucide:pencil-line" size={15} />{t(label)}</span>
      {range ? <RangeInputs value={draft?.range ?? rangeInput(range)} invalid={draft?.invalid}
        onChange={(parts) => store.change(field, {
          text: rangeText(parts) === rangeText(rangeInput(range)) ? field.text : rangeText(parts),
          range: parts, invalid: invalidRange(parts),
        })} /> :
        <Textarea ref={area} rows={1} dir="auto" value={text} aria-label={editLabel}
          placeholder={t("Write your suggested wording…")} textareaSize="sm"
          onChange={(event) => store.change(field, { text: event.target.value })} />}
      <span className={frame.actions}>
        <span className={frame.hint}>
          {removal ? t("Removal suggested") : range ? t("Leave one limit blank for an open range.") : t("Only you can see this draft.")}
        </span>
        {range && field.text && <Button type="button" className={frame.removal} variant="ghost" size="sm" onClick={() => {
          if (removal) store.change(field, { text: field.text });
          else {
            store.change(field, { text: "", range: { min: "", max: "", unit: range.unit } });
            close();
          }
        }}>{removal ? t("Restore range") : t("Suggest removal")}</Button>}
        <Button type="button" variant="ghost" size="sm" onClick={() => close(true)}>{t("Cancel")}</Button>
        <Button type="button" variant="accent" size="sm" disabled={draft?.invalid} onClick={() => close()}>
          <Icon icon="lucide:check" size={15} />{t("Done")}
        </Button>
      </span>
    </Wrapper>;
  }
  const open = () => store.open(path, extra);
  const changed = draft && (draft.invalid || text.trim() !== field.text.trim());
  const addition = path.endsWith(".addition");
  return <>
    <Wrapper role="button" tabIndex={0} className={addition && !changed ? styles.add : frame.target}
      data-suggest-field={path} data-extra={extra || undefined} data-changed={changed || undefined} data-invalid={draft?.invalid || undefined}
      aria-label={addition ? t("Add information") + " · " + t(label) : editLabel}
      onClick={(event) => {
        if ((event.target as Element).closest("a,button,[data-citation-control]")) return;
        event.stopPropagation();
        caret.current = range ? null : clickedCaret(event, text);
        open();
      }}
      onKeyDown={(event) => {
        if (event.target === event.currentTarget && (event.key === "Enter" || event.key === " ")) {
          event.preventDefault();
          event.stopPropagation();
          open();
        }
      }}>
      {changed ? <span dir="auto" className={styles.revised}>{text || (range ? t("Removal suggested") : t("Remove this text"))}</span> : children}
      {(!addition || changed) && <Icon icon="lucide:pencil-line" size={13} className={frame.pen} />}
    </Wrapper>
    {changed && <button type="button" className={frame.reset} onClick={() => store.reset(path)}
      aria-label={t("Undo") + " · " + t(label)}>
      {draft.invalid ? t("Check range") : t("Edited")} · {t("Undo")}
    </button>}
  </>;
}
