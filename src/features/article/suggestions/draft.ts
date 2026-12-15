import type { SuggestionField, SuggestionSource } from "./suggestion";
import type { RangeInput } from "../RangeInputs";

export interface DraftValue {
  text: string;
  range?: RangeInput;
  invalid?: boolean;
}
type Drafts = ReadonlyMap<string, DraftValue>;
type Panel = "review" | "discard" | "sent" | null;
interface State {
  drafts: Drafts;
  active: { path: string; before: Drafts; extra: boolean } | null;
  past: Drafts[];
  future: Drafts[];
  panel: Panel;
  sending: boolean;
  note: string;
  url: string;
  drawer: boolean;
}

export function hasUnsentWork(state: State) {
  return state.panel !== "sent" && !!(state.drafts.size || state.note || state.url);
}

export function activeDraftChanged({ active, drafts }: State): boolean {
  if (!active) return false;
  const previous = active.before.get(active.path);
  const current = drafts.get(active.path);
  return previous?.text !== current?.text || !!previous?.invalid !== !!current?.invalid ||
    previous?.range?.min !== current?.range?.min || previous?.range?.max !== current?.range?.max ||
    previous?.range?.unit !== current?.range?.unit;
}

// One undo step per visit to a field. While typing, native text undo still works.
// Map snapshots share unchanged entries, including long passages.
function finish(state: State): State {
  if (!state.active) return state;
  const { before } = state.active;
  if (!activeDraftChanged(state)) {
    return { ...state, drafts: before, active: null };
  }
  return { ...state, active: null, past: [...state.past.slice(-59), before], future: [] };
}

export function createDraft(source: SuggestionSource, remember: (dirty: boolean) => void) {
  const fields = new Map(source.fields.map((field) => [field.path, field]));
  let state: State = {
    drafts: new Map(), active: null, past: [], future: [], panel: null,
    sending: false, note: "", url: "", drawer: false,
  };
  const listeners = new Set<() => void>();
  function patch(changes: Partial<State>) {
    state = { ...state, ...changes };
    remember(hasUnsentWork(state));
    listeners.forEach((notify) => notify());
  }
  return {
    fields,
    snapshot: () => state,
    subscribe(notify: () => void) {
      listeners.add(notify);
      return () => { listeners.delete(notify); };
    },
    patch,
    open(path: string, extra = false) {
      const next = finish(state);
      patch({ ...next, active: { path, before: next.drafts, extra }, panel: null, drawer: false });
    },
    change(field: SuggestionField, value: DraftValue) {
      const drafts = new Map(state.drafts);
      if (!value.invalid && value.text === field.text) drafts.delete(field.path);
      else drafts.set(field.path, value);
      patch({ drafts });
    },
    close(cancel = false) {
      if (!state.active) return;
      if (cancel) patch({ drafts: state.active.before, active: null });
      else patch(finish(state));
    },
    reset(path: string) {
      const next = finish(state);
      if (!next.drafts.has(path)) return;
      const drafts = new Map(next.drafts);
      drafts.delete(path);
      patch({ ...next, drafts, past: [...next.past.slice(-59), next.drafts], future: [] });
    },
    undo() {
      const next = finish(state);
      const drafts = next.past[next.past.length - 1];
      if (drafts) patch({ ...next, drafts, past: next.past.slice(0, -1), future: [...next.future, next.drafts] });
    },
    redo() {
      const next = finish(state);
      const drafts = next.future[next.future.length - 1];
      if (drafts) patch({ ...next, drafts, past: [...next.past, next.drafts], future: next.future.slice(0, -1) });
    },
  };
}

export type ReaderDraft = ReturnType<typeof createDraft>;
