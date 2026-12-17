// @vitest-environment jsdom
import { render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { ContributorRoster, ContributorRosterEntry } from "@/data/contributorRoster";
import type { NormalizedUserProfile } from "@/data/userProfiles";
import { AboutMissionMarkdown } from "./AboutMissionMarkdown";
import { AboutPage, resolveAboutPeopleTitle } from "./AboutPage";

const { format } = vi.hoisted(() => ({
  format: (text: string, values?: Record<string, unknown>) =>
    text.replace(/{{\s*(\w+)\s*}}/g, (_, key: string) => String(values?.[key] ?? "")),
}));
vi.mock("@/i18n/server", () => ({ t: format, getRequestLocale: () => "en" }));
vi.mock("@/i18n/client", async (importOriginal) => ({ ...(await importOriginal<object>()), useT: () => format }));
vi.mock("./MoleculeImage", () => ({ MoleculeImage: () => null }));
vi.mock("@/components/common/PublicTocStrip", () => ({ PublicTocStrip: () => null }));

const entry = (key: string) => ({ profile: { key }, referenceCount: 1 }) as unknown as ContributorRosterEntry;
const roster = (overrides: Partial<ContributorRoster>): ContributorRoster =>
  ({ founder: entry("JOSIE"), staff: [], contributors: [], ...overrides });

describe("About people heading", () => {
  it("names founders alone and restores contributors when other credits appear", () => {
    const base = { contributorsSectionTitle: "Founders & Contributors", roster: null, hasTranslationCredits: false };
    expect(resolveAboutPeopleTitle({ ...base, founderCount: 2 })).toBe("Founders");
    expect(resolveAboutPeopleTitle({ ...base, founderCount: 2, hasTranslationCredits: true })).toBe("Founders & Contributors");
    expect(resolveAboutPeopleTitle({ ...base, founderCount: 0 })).toBe("Founders & Contributors");
    expect(resolveAboutPeopleTitle({ ...base, founderCount: 0, roster: roster({}) })).toBe("Founder");
    expect(resolveAboutPeopleTitle({ ...base, founderCount: 0, roster: roster({ contributors: [entry("A")] }) }))
      .toBe("Founders & Contributors");
  });
});

describe("About page", () => {
  it("matches the heading and contents entry to founders and puts the reuse exception before the files", () => {
    const founders = [
      { key: "LYREA", name: "Lyrea" },
      { key: "JOSIE", name: "Josie Kins" },
    ] as unknown as NormalizedUserProfile[];
    render(
      <AboutPage
        founderProfiles={founders}
        previewSnapshots={[{ json: '{\n  "title": "Caffeine"\n}', truncated: false }]}
        downloads={{ substances: true }}
        reuseContent={<p>Detailed CC0 and MIT terms</p>}
      />,
    );

    const people = document.getElementById("contributors")!;
    expect(within(people).getByRole("heading", { level: 2, name: "Founders" })).toBeInTheDocument();
    expect(screen.queryByText("Founders & Contributors")).toBeNull();

    const data = document.getElementById("data")!;
    const summary = data.querySelector("[data-about-reuse-summary]")!;
    const firstDownload = within(data).getByRole("button", { name: /SubstanceIndex\.json/ });
    const detail = within(data).getByText("Detailed CC0 and MIT terms");
    expect(within(summary as HTMLElement).getByRole("link", { name: "License & reuse" })).toHaveAttribute("href", "/docs/license");
    expect(summary.compareDocumentPosition(firstDownload) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(firstDownload.compareDocumentPosition(detail) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});

describe("About prose", () => {
  it("uses the reader-scaled lead and body type within a reading measure", () => {
    const { container } = render(
      <AboutMissionMarkdown content={"Opening mission lead.\n\nReview **paragraph**.\n\n- Listed collection"} />,
    );
    expect(container.firstElementChild).toHaveClass("max-w-[65ch]");
    const [lead, body] = container.querySelectorAll("p");
    expect(lead.className).toContain("text-[length:var(--type-size-lead)]");
    expect(body).toHaveClass("type-supporting-copy");
    expect(container.querySelector("ul")).toHaveClass("type-supporting-copy");
    expect(container.innerHTML).not.toMatch(/text-\[1\.0625rem\]|text-\[1\.125rem\]/);
  });
});
