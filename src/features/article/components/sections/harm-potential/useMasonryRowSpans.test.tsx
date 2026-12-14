// @vitest-environment jsdom
import { render } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { getMasonryRowSpan, useMasonryRowSpans } from "./useMasonryRowSpans";

function Cards() {
  const ref = useMasonryRowSpans<HTMLDivElement>(2);
  return (
    <div ref={ref}>
      <section>First</section>
      <section>Second</section>
    </div>
  );
}

it("batches resized toxicity cards outside the observer and cancels on unmount", () => {
  let notify = () => {};
  let paint = () => {};
  const cancel = vi.fn();
  const queue = vi.fn((callback: () => void) => {
    paint = callback;
    return 1;
  });
  vi.stubGlobal("requestAnimationFrame", queue);
  vi.stubGlobal("cancelAnimationFrame", cancel);
  vi.stubGlobal(
    "ResizeObserver",
    class {
      constructor(callback: () => void) {
        notify = callback;
      }
      observe() {}
      disconnect() {}
    },
  );
  try {
    const { getByText, unmount } = render(<Cards />);
    const first = getByText("First");
    const initial = first.style.gridRowStart;
    vi.spyOn(first, "getBoundingClientRect").mockReturnValue(
      new DOMRect(0, 0, 200, 120),
    );
    notify();
    notify();
    expect(first.style.gridRowStart).toBe(initial);
    expect(queue).toHaveBeenCalledOnce();
    paint();
    expect(first.style.gridRowStart).toBe(`span ${getMasonryRowSpan(120)}`);
    notify();
    unmount();
    expect(cancel).toHaveBeenCalledWith(1);
  } finally {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  }
});
