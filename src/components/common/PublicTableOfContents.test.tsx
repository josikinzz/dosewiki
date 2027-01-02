// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { PublicTableOfContents } from "./PublicTableOfContents";

const items = ["intro", "dose", "effects", "status", "feedback"].map((id) => ({
  id, label: id, icon: "lucide:file-text",
}));

function renderContents() {
  const positions = { intro: -300, dose: 80, effects: -100, status: 1750, feedback: 2100 };
  vi.spyOn(document.documentElement, "scrollHeight", "get").mockReturnValue(3000);
  vi.stubGlobal("innerHeight", 900);
  vi.stubGlobal("scrollY", 500);
  const section = (id: keyof typeof positions) => (
    <section
      id={id}
      ref={(node) => {
        if (!node) return;
        node.getBoundingClientRect = () => new DOMRect(0, positions[id], 300, 300);
        node.scrollIntoView = vi.fn();
      }}
    >
      <button>{id}</button>
    </section>
  );

  render(
    <>
      <PublicTableOfContents items={items} />
      {section("intro")}
      <aside className="theme-article-infobox" style={{ float: "right" }}>
        {section("dose")}
      </aside>
      {section("effects")}
      {section("status")}
      {section("feedback")}
    </>,
  );
  return positions;
}

afterEach(() => {
  window.history.replaceState(null, "", "/");
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const currentIs = (id: string) =>
  waitFor(() => expect(screen.getByRole("link", { current: "location" })).toHaveTextContent(id));

it("follows the main column until the reader jumps to, or uses, the floating panel", async () => {
  const positions = renderContents();
  await currentIs("effects");
  fireEvent.click(screen.getByRole("link", { name: "dose" }));
  await currentIs("dose");
  positions.dose = -400;
  fireEvent.scroll(window);
  await currentIs("effects");
  positions.dose = 80;
  fireEvent.scroll(window);
  await currentIs("effects");
  screen.getByRole("button", { name: "dose" }).focus();
  await currentIs("dose");
});

it("tracks the same section in normal reading order once it stops floating", async () => {
  const positions = renderContents();
  await currentIs("effects");
  screen.getByRole("complementary").style.float = "none";
  positions.effects = 600;
  fireEvent.resize(window);
  await currentIs("dose");
});

it("honors both closing links at the same scroll position, then forgets the old hash", async () => {
  const positions = renderContents();
  positions.status = 180;
  positions.feedback = 520;
  vi.stubGlobal("scrollY", 2100);
  fireEvent.scroll(window);
  await currentIs("feedback");
  window.history.replaceState(null, "", "#status");
  fireEvent(window, new HashChangeEvent("hashchange"));
  await currentIs("status");
  vi.stubGlobal("scrollY", 500);
  Object.assign(positions, { status: 1780, feedback: 2120 });
  fireEvent.scroll(window);
  await currentIs("effects");
  vi.stubGlobal("scrollY", 2100);
  Object.assign(positions, { status: 180, feedback: 520 });
  fireEvent.scroll(window);
  await currentIs("feedback");
  fireEvent.click(screen.getByRole("link", { name: "status" }));
  await currentIs("status");
  fireEvent.click(screen.getByRole("link", { name: "feedback" }));
  await currentIs("feedback");
});

it("moves on once the next heading is well into view, before it reaches the top", async () => {
  const positions = renderContents();
  await currentIs("effects");
  positions.status = 500;
  fireEvent.scroll(window);
  await currentIs("effects");
  positions.status = 400;
  fireEvent.scroll(window);
  await currentIs("status");
});

it("keeps a short section current after a jump, until the reader scrolls on", async () => {
  const positions = renderContents();
  await currentIs("effects");
  fireEvent.click(screen.getByRole("link", { name: "status" }));
  Object.assign(positions, { status: 0, feedback: 200 });
  fireEvent.scroll(window);
  await currentIs("status");
  Object.assign(positions, { status: -60, feedback: 140 });
  fireEvent.scroll(window);
  await currentIs("feedback");
});

it("accepts a reorder on the section link and on its handle", () => {
  const move = vi.fn();
  render(
    <PublicTableOfContents
      items={items}
      movableIds={["intro", "dose"]}
      onMoveItem={move}
    />,
  );
  const source = screen.getByRole("button", { name: "Reorder dose" });
  const targets = [
    screen.getByRole("link", { name: "intro" }),
    screen.getByRole("button", { name: "Reorder intro" }),
  ];
  for (const target of targets) {
    const dataTransfer = { setDragImage: vi.fn(), setData: vi.fn() };
    fireEvent.dragStart(source, { dataTransfer });
    fireEvent.dragOver(target, { dataTransfer });
    fireEvent.drop(target, { dataTransfer });
    expect(move).toHaveBeenLastCalledWith("dose", "intro", expect.any(String));
    move.mockClear();
  }
});
