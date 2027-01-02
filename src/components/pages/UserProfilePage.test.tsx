// @vitest-environment jsdom
import { render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { NormalizedUserProfile } from "@/data/userProfiles";
import type { ContributorEffectCredit } from "@/types/effectCredits";
import type { ReportCardModel } from "@/types/tripReport";
import { UserProfilePage } from "./UserProfilePage";

const { format } = vi.hoisted(() => ({
  format: (text: string, values?: Record<string, unknown>) =>
    text.replace(/{{\s*(\w+)\s*}}/g, (_, key: string) => String(values?.[key] ?? "")),
}));
vi.mock("@/i18n/server", () => ({ t: format, getRequestLocale: () => "en" }));
vi.mock("@/i18n/client", async (importOriginal) => ({ ...(await importOriginal<object>()), useT: () => format }));
vi.mock("@/features/effects/gallery/ContributorWorksCarousel", () => ({ ContributorWorksCarousel: () => null }));
vi.mock("@/features/reports/components/ReportCard", () => ({
  ReportCard: ({ report }: { report: ReportCardModel }) => <span>{report.title}</span>,
}));

const profile = (overrides: Partial<NormalizedUserProfile> = {}) =>
  ({
    key: "JOHNARCHIBALDWHEELER",
    displayName: "John Archibald Wheeler",
    role: "Physicist",
    links: [],
    hasCustomBio: false,
    bio: "",
    archival: true,
    ...overrides,
  }) as unknown as NormalizedUserProfile;

const reports = ["One", "Two"].map((title) => ({ slug: title, title }) as unknown as ReportCardModel);
const credits = [
  { slug: "empathy", name: "Empathy, affection, and sociability enhancement" },
] as unknown as ContributorEffectCredit[];

describe("UserProfilePage", () => {
  it("uses neutral copy for an archival profile with no listed work", () => {
    render(<UserProfilePage profile={profile()} history={[]} />);
    expect(screen.getByText("No public contributions are listed for this profile.")).toBeVisible();
    expect(screen.getByTestId("archival-notice")).toBeVisible();
    expect(screen.getByTestId("contributor-role")).toHaveTextContent("Physicist");
    expect(screen.queryByRole("navigation", { name: /contributions/ })).toBeNull();
  });

  it("links section counts under the handle to anchored sections and omits the empty state", () => {
    render(<UserProfilePage profile={profile()} history={[]} tripReports={reports} effectArticles={credits} />);
    const counts = screen.getByRole("navigation", { name: "John Archibald Wheeler contributions" });
    const reportLink = within(counts).getByRole("link", { name: "2 experience reports" });
    expect(reportLink).toHaveAttribute("href", "#profile-trip-reports");
    expect(within(counts).getByRole("link", { name: "1 effect article" })).toHaveAttribute("href", "#profile-effect-articles");
    expect(document.getElementById("profile-trip-reports")).toBeInTheDocument();
    expect(document.getElementById("profile-effect-articles")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: credits[0].name })).toBeVisible();
    expect(screen.queryByTestId("profile-empty-state")).toBeNull();
  });

  it("renders nothing below an artist showcase when a pure artist has no other work", () => {
    const { container } = render(
      <UserProfilePage profile={profile()} history={[]} sectionsOnly hideBio showEmptyState={false} />,
    );
    expect(container.textContent).toBe("");
  });

  it("lists an artist's other contributions below the showcase", () => {
    render(
      <UserProfilePage profile={profile()} history={[]} tripReports={reports} sectionsOnly hideBio showEmptyState={false} />,
    );
    expect(screen.getByRole("heading", { name: "Experience reports" })).toBeVisible();
    expect(screen.getByText("One")).toBeVisible();
  });
});
