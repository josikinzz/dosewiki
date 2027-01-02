// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { LegalityCountryList } from "./LegalitySectionView.client";

const rows = (count: number) =>
  Array.from({ length: count }, (_, index) => ({
    key: `c${index}`,
    row: <p id={`country-${index}`}>Country {index}</p>,
  }));
const foldedCount = () => document.querySelectorAll("[data-legality-folded]").length;

afterEach(() => {
  cleanup();
  window.location.hash = "";
});

it("folds a long list and opens it from the button", () => {
  render(<LegalityCountryList rows={rows(30)} />);
  expect(foldedCount()).toBe(20);
  fireEvent.click(screen.getByRole("button", { name: "Show 20 more countries" }));
  expect(foldedCount()).toBe(0);
  fireEvent.click(screen.getByRole("button", { name: "Show fewer countries" }));
  expect(foldedCount()).toBe(20);
});

it("shows a short list in full", () => {
  render(<LegalityCountryList rows={rows(12)} />);
  expect(foldedCount()).toBe(0);
  expect(screen.queryByRole("button")).toBeNull();
});

it("opens the list for a link to a folded country", () => {
  render(<LegalityCountryList rows={rows(30)} />);
  window.location.hash = "country-25";
  act(() => void window.dispatchEvent(new HashChangeEvent("hashchange")));
  expect(foldedCount()).toBe(0);
  fireEvent.click(screen.getByRole("button", { name: "Show fewer countries" }));
  expect(foldedCount()).toBe(20);
});
