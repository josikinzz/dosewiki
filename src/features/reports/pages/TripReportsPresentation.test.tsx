// @vitest-environment jsdom
import { render, screen, within } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { UiLocaleProvider } from "@/i18n/client";
import type { ReportCardModel } from "@/types/tripReport";
import { publicHref } from "@/utils/publicHref";
import { ReportShelf } from "./TripReportsPresentation";

const report: ReportCardModel = {
  slug: "a-story",
  title: "A story",
  featured: true,
  subject: { name: "Reader", profile_key: "READER", trip_date: "2020" },
  substances: [{ name: "DCK", dose: "10 mg" }],
};
const props = {
  reportHref: publicHref.report,
  substanceLinks: { DCK: "/deschloroketamine", LSD: "/lsd" },
  expanded: false,
  onExpandedChange: vi.fn(),
};

it("links the shelf title, story and byline independently and keeps short shelves readable", () => {
  render(<ReportShelf {...props} group={{
    kind: "substance", anchor: "substance-dck", name: "DCK", reports: [report],
  }} />);
  expect(screen.getByRole("link", { name: "DCK" })).toHaveAttribute("href", "/deschloroketamine");
  const story = screen.getByRole("link", { name: /A story.*Featured report/ });
  expect(story).toHaveAttribute("href", "/reports/a-story");
  expect(story.closest("li")).toHaveTextContent("10 mg · 2020 · Reader");
  expect(screen.getByRole("link", { name: "Reader" })).toHaveAttribute("href", "/contributors/reader");
  expect(document.querySelector("a a, button a, a button")).toBeNull();
});

it("keeps combination links in the reader language and leaves unresolved names and group labels as text", () => {
  const combination = { ...report, substances: [{ name: "DCK" }, { name: "LSD" }, { name: "Unknown" }] };
  render(<UiLocaleProvider locale="fr"><ReportShelf {...props} group={{
    kind: "mixed", anchor: "substance-combinations", name: "Combinations", reports: [combination],
  }} /></UiLocaleProvider>);
  expect(screen.queryByRole("link", { name: /Combinations|Unknown/ })).toBeNull();
  expect(screen.getByRole("listitem")).toHaveTextContent("DCK + LSD + Unknown");
  expect(screen.getByRole("link", { name: /A story/ })).toHaveAttribute("href", "/read/fr/reports/a-story");
  expect(screen.getByRole("link", { name: "LSD" })).toHaveAttribute("href", "/read/fr/lsd");
  expect(screen.getByRole("link", { name: "DCK" })).toHaveAttribute("href", "/read/fr/deschloroketamine");
  expect(screen.getByRole("link", { name: "Reader" })).toHaveAttribute("href", "/read/fr/contributors/reader");
  expect(document.querySelector("a a")).toBeNull();
});

it("links an author heading only when every report belongs to that profile", () => {
  const group = { kind: "author" as const, anchor: "author-reader", name: "Reader", reports: [report] };
  const { rerender } = render(<ReportShelf {...props} group={group} />);
  const heading = () => within(screen.getByRole("heading", { name: "Reader" }));
  expect(heading().getByRole("link")).toHaveAttribute("href", "/contributors/reader");
  expect(screen.getByRole("listitem")).toHaveTextContent("DCK · 10 mg · 2020");
  const other = { ...report, slug: "another-story", subject: { name: "Reader" } };
  rerender(<ReportShelf {...props} group={{ ...group, reports: [report, other] }} />);
  expect(heading().queryByRole("link")).toBeNull();
  expect(screen.getByRole("link", { name: "Reader" })).toHaveAttribute("href", "/contributors/reader");
});
