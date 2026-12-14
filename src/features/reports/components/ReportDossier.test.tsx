// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { formatMessage } from "@/i18n/messages";
import { iconHref } from "@/utils/josieIcons";
import { ReportDossier } from "./ReportDossier";

const t = formatMessage;

function badgeIconHref(name: string) {
  const badge = screen.getByText(name).closest(".theme-report-dossier-substance")!;
  return badge.querySelector("use")!.getAttribute("href");
}

describe("ReportDossier", () => {
  it("shows each substance's own icon and falls back to the beaker", () => {
    render(
      <ReportDossier
        subject={{ name: "Reader" }}
        substances={[
          { name: "Brotizolam", dose: "0.75mg", roa: "oral" },
          { name: "Alcohol", roa: "oral" },
          { name: "LSD" },
          { name: "Mystery tea" },
        ]}
        substanceLinks={{ Brotizolam: "/brotizolam", LSD: "/lsd" }}
        t={t}
      />,
    );
    expect(badgeIconHref("Brotizolam")).toBe(iconHref("substance:brotizolam"));
    expect(badgeIconHref("Alcohol")).toBe(iconHref("substance:alcohol"));
    expect(badgeIconHref("LSD")).toBe(iconHref("substance:lsd"));
    expect(badgeIconHref("Mystery tea")).toBe(iconHref("lucide:beaker"));
  });

  it("resolves the icon from the linked article when the name is a variant", () => {
    render(
      <ReportDossier
        subject={{ name: "Reader" }}
        substances={[{ name: "Blotter tab" }]}
        substanceLinks={{ "Blotter tab": "/lsd" }}
        t={t}
      />,
    );
    expect(badgeIconHref("Blotter tab")).toBe(iconHref("substance:lsd"));
  });
});
