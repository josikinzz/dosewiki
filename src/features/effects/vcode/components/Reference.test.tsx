// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { Reference } from "./Reference";

const citations = [
  { text: "Klüver (1966)", url: "https://example.org/kluver", from: "1" },
  { text: "Abraham (1983)", url: "https://example.org/abraham", from: "2" },
];

beforeEach(() => {
  Object.defineProperty(HTMLElement.prototype, "scrollIntoView", { configurable: true, value: vi.fn() });
});

afterEach(() => {
  window.history.replaceState(null, "", "/");
  Reflect.deleteProperty(HTMLElement.prototype, "scrollIntoView");
});

it("renders a run of markers in one superscript", () => {
  const { container } = render(<Reference to={["1", "2"]} citations={citations} />);

  expect(container.querySelectorAll("sup")).toHaveLength(1);
  expect(screen.getAllByRole("link").map((link) => link.getAttribute("href"))).toEqual(["#cite-1", "#cite-2"]);
});

it("moves focus to the cited paper when a marker is activated from the keyboard", async () => {
  const user = userEvent.setup();
  render(
    <>
      <p>
        Text
        <Reference to={["1", "2"]} citations={citations} />
      </p>
      <ol>
        <li id="cite-1" tabIndex={-1}>Klüver</li>
        <li id="cite-2" tabIndex={-1}>Abraham</li>
      </ol>
    </>,
  );

  const marker = screen.getAllByRole("link")[1];
  marker.focus();
  await user.keyboard("{Enter}");

  expect(document.activeElement?.id).toBe("cite-2");
  expect(window.location.hash).toBe("#cite-2");
});
