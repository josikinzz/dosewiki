// @vitest-environment jsdom
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { PublicProfileHistoryEntry } from "@server/data/publicData.changelog";
import type { ReportCardModel } from "@/types/tripReport";
import { UserContributionsSection, UserTripReportsSection } from "./UserProfileExpandableSections";

vi.mock("@/features/reports/components/ReportCard", () => ({
  ReportCard: ({ report, href }: { report: ReportCardModel; href: string }) => <a href={href}>{report.title}</a>,
}));
vi.mock("@/components/changelog/HistoryDiff", () => ({
  HistoryDiff: ({ id }: { id: string }) => <div id={id} data-testid="raw-diff">raw field diff</div>,
}));

const report = (title: string) => ({ slug: title.toLowerCase(), title, featured: false }) as unknown as ReportCardModel;

const entry = (
  id: string,
  createdAt: string,
  message: string,
  articles = [{ id: 1, title: "DMT", slug: "dmt" }],
): PublicProfileHistoryEntry => ({
  id,
  createdAt,
  commit: { sha: "", url: "", message },
  articles,
  hasDiff: true,
  submittedBy: "LYREA",
});

describe("UserTripReportsSection", () => {
  it("keeps the toggle in place and reveals the next reports after it", async () => {
    const user = userEvent.setup();
    render(
      <UserTripReportsSection
        profileKey="nervewing"
        tripReports={["Alpha", "Bravo", "Charlie", "Delta", "Echo"].map(report)}
      />,
    );
    const toggle = screen.getByRole("button", { name: "experience reports, 2 more" });
    expect(toggle).toHaveTextContent("+2");
    expect(screen.queryByRole("link", { name: "Delta" })).toBeNull();

    toggle.focus();
    await user.keyboard("{Enter}");
    const fourth = screen.getByRole("link", { name: "Delta" });
    expect(toggle).toHaveFocus();
    expect(toggle.compareDocumentPosition(fourth) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(
      screen.getByRole("link", { name: "Charlie" }).compareDocumentPosition(toggle) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();

    await user.tab();
    expect(fourth).toHaveFocus();
    await user.tab({ shift: true });
    expect(toggle).toHaveFocus();
  });
});

describe("UserContributionsSection", () => {
  const history = [
    entry("a", "2026-03-04T13:40:44Z", "Dev editor update - 3/4/2026, 1:40:44 PM"),
    entry("b", "2026-03-04T13:40:05Z", "Dev editor update - Rewrote the dose tables from the reviewed sources"),
    entry("c", "2026-03-03T09:12:00Z", "Inline edit \u2014 dosage.routes[oral]"),
    entry("d", "2026-03-02T09:12:00Z", "Added a source \u2014 Strassman 1994"),
    entry("e", "2026-03-01T08:00:00Z", "Dev editor update - Older edit", [{ id: 2, title: "LSD", slug: "lsd" }]),
  ];

  it("shows one timestamp per edit, keeps authored summaries and drops generated ones", () => {
    render(<UserContributionsSection profileKey="lyrea" history={history} />);
    const rows = screen.getAllByTestId("contribution-row");
    expect(rows).toHaveLength(4);
    const times = rows.map((row) => within(row).getAllByText((_, node) => node?.tagName === "TIME"));
    expect(times.every((found) => found.length === 1)).toBe(true);
    expect(times[0][0].textContent).toMatch(/\d:\d{2}:\d{2}/);
    expect(times[2][0].textContent).not.toMatch(/\d:\d{2}:\d{2}/);
    expect(within(rows[0]).getByText("Updated the article")).toBeVisible();
    expect(rows[0].textContent).not.toMatch(/PM|AM/i);
    expect(within(rows[1]).getByText("Rewrote the dose tables from the reviewed sources")).toBeVisible();
    expect(within(rows[0]).getByRole("link", { name: "DMT" })).toHaveAttribute("href", expect.stringContaining("dmt"));
  });

  it("gives each disclosure a unique name and keeps the toggle before revealed rows", async () => {
    const user = userEvent.setup();
    render(<UserContributionsSection profileKey="lyrea" history={history} />);
    const toggle = screen.getByRole("button", { name: "contributions, 1 more" });
    toggle.focus();
    await user.keyboard("{Enter}");
    expect(toggle).toHaveFocus();
    const lsd = screen.getByRole("link", { name: "LSD" });
    expect(toggle.compareDocumentPosition(lsd) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    await user.tab();
    expect(lsd).toHaveFocus();

    const names = screen
      .getAllByRole("button", { name: /^Show details of the/ })
      .map((button) => button.getAttribute("aria-label"));
    expect(names).toHaveLength(5);
    expect(new Set(names).size).toBe(5);
    expect(names[0]).toContain("DMT");
  });

  it("opens with a historical summary and keeps the raw diff behind a nested disclosure", async () => {
    const user = userEvent.setup();
    render(<UserContributionsSection profileKey="lyrea" history={history} />);
    const [, , inlineRow] = screen.getAllByTestId("contribution-row");
    await user.click(within(inlineRow).getByRole("button", { name: /^Show details/ }));

    const details = within(inlineRow).getByTestId("contribution-details");
    expect(within(details).getByText("Historical snapshot")).toBeVisible();
    expect(details).toHaveTextContent(/The current article may differ/);
    expect(details).toHaveTextContent(/Changed section:.*Dosage/);
    expect(within(details).getByRole("link", { name: "Read the current DMT article" })).toBeVisible();
    expect(screen.queryByTestId("raw-diff")).toBeNull();

    const raw = within(details).getByRole("button", { name: /^Show technical field changes/ });
    raw.focus();
    await user.keyboard("{Enter}");
    expect(screen.getByTestId("raw-diff")).toBeVisible();
    expect(raw).toHaveAttribute("aria-expanded", "true");
  });
});
