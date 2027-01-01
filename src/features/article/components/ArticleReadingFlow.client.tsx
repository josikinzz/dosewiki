"use client";

import {
  Children,
  Component,
  Fragment,
  createContext,
  createRef,
  isValidElement,
  useContext,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { useReadingLayoutState } from "@/features/reading-layout/readingLayoutStore";
import { GUIDE_SECTION_ORDER } from "@/features/reading-layout/readingLayoutBootstrap";
import { useEditSlots } from "../EditSlots";

const media = "(min-width: 1200px)";
const phone = "(width < 768px)";
function subscribeWidth(onChange: () => void) {
  const queries = [window.matchMedia?.(media), window.matchMedia?.(phone)];
  for (const query of queries) query?.addEventListener("change", onChange);
  return () => {
    for (const query of queries) query?.removeEventListener("change", onChange);
  };
}

const ReadingContext = createContext<{
  infobox: boolean;
  order: readonly string[];
  sections: ReactNode;
  inlineWarnings?: ReactNode;
} | null>(null);

export const useArticleInfobox = () =>
  useContext(ReadingContext)?.infobox ?? false;

export function ReadingSection({
  children,
  section,
}: {
  children: ReactNode;
  section?: string;
}) {
  const slots = useEditSlots();
  return (
    <div
      className="theme-article-section-bleed space-y-2"
      data-section={section}
    >
      {children}
      {section && slots?.section?.(section)}
    </div>
  );
}

interface OpeningProps {
  heading?: ReactNode;
  facts?: ReactNode;
  summary?: ReactNode;
  title?: string;
  dosageSection?: ReactNode;
}

// Keep the dose panel in the same keyed slot in every layout. Only the facts
// move in or out of it. Sorting the actual siblings also sorts the tab stops.
export function ArticleOpening({
  heading,
  facts,
  summary,
  title,
  dosageSection,
}: OpeningProps) {
  const reading = useContext(ReadingContext);
  const slots = useEditSlots();
  const infobox = reading?.infobox ?? false;
  const intro = (slots || heading || facts || summary || reading?.inlineWarnings) && (
    <div key="intro" data-section="introduction">
      <div
        id="introduction"
        className={
          infobox
            ? "theme-article-lead scroll-mt-24"
            : reading?.inlineWarnings
              ? "theme-article-warned scroll-mt-6"
              : "theme-article-hero relative scroll-mt-6 overflow-hidden rounded-card p-6 shadow-[var(--theme-elevation-2xl)] sm:p-8"
        }
      >
        {slots ? (
          <div data-hero-row className="flex items-start justify-between gap-2">
            {heading}
            <div data-hero-action className="ms-auto shrink-0 md:hidden">{slots.action}</div>
          </div>
        ) : heading}
        {reading?.inlineWarnings}
        {!infobox && facts}
        {summary}
        {slots?.section?.("introduction")}
      </div>
    </div>
  );
  if (!reading)
    return (
      <>
        {intro}
        {dosageSection}
      </>
    );
  const dose = (
    <aside
      key="dose"
      className={infobox ? "theme-article-infobox" : "theme-article-dose-slot"}
      role={infobox ? undefined : "none"}
      aria-label={infobox ? title : undefined}
    >
      {infobox && facts}
      {dosageSection}
    </aside>
  );
  const sections = new Map<string, ReactNode>([
    ["introduction", intro],
    ["dosage-duration", dose],
  ]);
  Children.forEach(reading.sections, (child) => {
    if (isValidElement<{ section: string }>(child)) {
      sections.set(child.props.section, child);
    }
  });

  // A float must precede the text flowing around it. In the stacked view,
  // Introduction and Dosage can each be moved independently.
  const order = infobox
    ? ["dosage-duration", "introduction", ...reading.order.slice(2)]
    : reading.order;
  return order.map((id) => <Fragment key={id}>{sections.get(id)}</Fragment>);
}

interface FlowProps {
  className: string;
  infobox: boolean;
  pending: boolean;
  order: readonly string[];
  children: ReactNode;
}

// Read before React moves any nodes. A layout effect alone sees the *new*
// positions, which can be several screens away after a change of preset.
class PositionedFlow extends Component<FlowProps> {
  private flow = createRef<HTMLDivElement>();
  private lastFocused: HTMLElement | null = null;
  private settleFrame?: number;

  componentWillUnmount() {
    if (this.settleFrame !== undefined) cancelAnimationFrame(this.settleFrame);
  }

  getSnapshotBeforeUpdate(previous: FlowProps) {
    const flow = this.flow.current;
    if (
      !flow ||
      previous.pending ||
      (previous.order === this.props.order &&
        previous.infobox === this.props.infobox)
    )
      return null;

    const active = document.activeElement;
    const focus =
      active instanceof HTMLElement && flow.contains(active) ? active : null;
    const rect = flow.getBoundingClientRect();
    const point = window.innerHeight / 2;
    // Choosing a preset moves focus into the TOC. A visible control inside
    // the sheet is a better anchor than the unrelated section next to it.
    const last = this.lastFocused;
    const lastRect = last?.getBoundingClientRect();
    const selected =
      lastRect &&
      lastRect.top >= 0 &&
      lastRect.bottom <= window.innerHeight &&
      lastRect.height > 0 &&
      rect.top < 0
        ? last
        : null;
    const target =
      focus ??
      selected ??
      (rect.top < 0 && rect.bottom > point
        ? document.elementFromPoint(rect.left + rect.width / 3, point)
        : null);
    if (!target || !flow.contains(target)) return null;
    const top = target.getBoundingClientRect().top;
    return { focus, target, top };
  }

  componentDidUpdate(
    _prev: FlowProps,
    _state: unknown,
    snapshot: ReturnType<PositionedFlow["getSnapshotBeforeUpdate"]>,
  ) {
    if (!snapshot) return;
    let { focus, target } = snapshot;
    // Facts switch parents. If a chemistry control was in use, find its
    // counterpart by the panel it operates, independent of the language.
    if (focus && !focus.isConnected) {
      const controls = focus.getAttribute("aria-controls");
      const flow = this.flow.current;
      if (!flow) return;
      const replacement = controls
        ? Array.from(
            flow.querySelectorAll<HTMLElement>("[aria-controls]"),
          ).find((node) => node.getAttribute("aria-controls") === controls)
        : focus.matches(".theme-hero-molecule-zoom")
          ? flow.querySelector<HTMLElement>(".theme-hero-molecule-zoom")
          : null;
      if (!replacement) return;
      target = focus = replacement;
    }
    if (focus && document.activeElement !== focus)
      focus.focus({ preventScroll: true });
    if (!target.isConnected) return;
    const restore = () => {
      const offset = target.getBoundingClientRect().top - snapshot.top;
      if (Math.abs(offset) > 0.5)
        window.scrollBy({ top: offset, behavior: "instant" });
    };
    restore();
    // A formerly offscreen section can replace its intrinsic placeholder
    // after layout. Correct once after paint, unless the reader moved on.
    if (this.settleFrame !== undefined) cancelAnimationFrame(this.settleFrame);
    if (typeof requestAnimationFrame === "undefined") return;
    const position = window.scrollY;
    this.settleFrame = requestAnimationFrame(() => {
      this.settleFrame = requestAnimationFrame(() => {
        this.settleFrame = undefined;
        if (target.isConnected && window.scrollY === position) restore();
      });
    });
  }

  render() {
    const { className, pending, infobox, children } = this.props;
    return (
      <div
        ref={this.flow}
        onFocusCapture={(event) => {
          this.lastFocused = event.target;
        }}
        className={className}
        data-flow-pending={pending || undefined}
        data-article-infobox={infobox || undefined}
      >
        {children}
      </div>
    );
  }
}

export function ArticleReadingFlow({
  opening,
  warnings,
  children,
  className,
}: {
  opening: ReactNode;
  warnings?: ReactNode;
  children: ReactNode;
  className: string;
}) {
  const layout = useSyncExternalStore(
    subscribeWidth,
    () => {
      if (window.matchMedia?.(media).matches) return "wide";
      return window.matchMedia?.(phone).matches ? "phone" : "compact";
    },
    () => null,
  );
  const { order } = useReadingLayoutState();
  const infobox =
    (layout === null || layout === "wide") &&
    order[0] === GUIDE_SECTION_ORDER[0] &&
    order[1] === GUIDE_SECTION_ORDER[1];
  // Name the substance before a long warning on phones. A custom order
  // must never move a warning below any of the reader's chosen sections.
  const nameFirst = layout === "phone" && order[0] === "introduction";
  const inlineWarnings = nameFirst ? warnings : null;
  return (
    <ReadingContext.Provider
      value={{ infobox, order, sections: children, inlineWarnings }}
    >
      <div
        className="theme-article-main"
        data-leading-warning={!nameFirst && warnings != null ? "" : undefined}
      >
        {!nameFirst && warnings}
        <PositionedFlow
          className={className}
          pending={layout === null}
          infobox={infobox}
          order={order}
        >
          {opening}
        </PositionedFlow>
      </div>
    </ReadingContext.Provider>
  );
}
