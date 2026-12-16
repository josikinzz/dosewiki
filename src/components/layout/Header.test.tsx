// @vitest-environment jsdom
import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { SITE_FLAVOR_CONFIG } from "@/config/siteFlavor";
import { getRouteChromeModel } from "@/utils/routeChrome";
import { Header } from "./Header";

const { format } = vi.hoisted(() => ({
  format: (text: string, values?: Record<string, unknown>) =>
    text.replace(/{{\s*(\w+)\s*}}/g, (_, key: string) => String(values?.[key] ?? "")),
}));
vi.mock("@/i18n/client", async (importOriginal) => ({ ...(await importOriginal<object>()), useT: () => format }));
vi.mock("next/navigation", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => "/",
  useSearchParams: () => new URLSearchParams(),
  useSelectedLayoutSegments: () => [],
}));
vi.mock("@/features/appearance/AppearanceControls", () => ({ AppearanceControls: () => null }));

const submenu = [
  { id: "first", label: "First child", href: "/substances", external: false },
  { id: "second", label: "Second child", href: "/effects", external: false },
];

function renderHeader() {
  const firstHref = getRouteChromeModel("/", "", SITE_FLAVOR_CONFIG, format).primaryNavItems[0].href;
  const base = getRouteChromeModel(firstHref, "", SITE_FLAVOR_CONFIG, format);
  const [first, ...rest] = base.primaryNavItems;
  const model = { ...base, primaryNavItems: [{ ...first, submenu }, ...rest] };
  render(<Header model={model} onNavigate={vi.fn()} />);
  return model;
}

describe("Header", () => {
  it("offers a no-script search form that submits q", () => {
    renderHeader();
    const form = screen.getByRole("search");
    expect(form.tagName).toBe("FORM");
    expect(form.getAttribute("method")).toBe("get");
    expect(form.getAttribute("action")).toBe("/search");
    expect(within(form).getByRole("searchbox")).toHaveAttribute("name", "q");
  });

  it("renders desktop submenus as hidden disclosures whose links stay in the DOM", () => {
    const model = renderHeader();
    const nav = screen.getByRole("navigation", { name: "Main navigation" });
    const item = model.primaryNavItems[0];

    const current = within(nav).getByRole("link", { current: "page" });
    expect(current).toHaveAccessibleName(item.label);
    const toggle = within(nav).getByRole("button", { name: `Show ${item.label} submenu` });
    expect(toggle).not.toHaveAttribute("aria-current");
    expect(toggle).not.toHaveAttribute("aria-haspopup");
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    const panel = document.getElementById(toggle.getAttribute("aria-controls") ?? "");
    expect(panel).toBeTruthy();
    expect(panel).toHaveAttribute("hidden");
    expect(panel?.querySelectorAll("[role=menu], [role=menuitem]")).toHaveLength(0);
    expect(panel?.querySelectorAll("a[href]")).toHaveLength(submenu.length);

    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    expect(panel).not.toHaveAttribute("hidden");

    fireEvent.keyDown(toggle, { key: "ArrowDown" });
    const links = within(panel as HTMLElement).getAllByRole("link");
    expect(links[0]).toHaveFocus();
    fireEvent.keyDown(links[0], { key: "ArrowDown" });
    expect(links[1]).toHaveFocus();
    fireEvent.keyDown(links[1], { key: "Escape" });
    expect(toggle).toHaveFocus();
    expect(panel).toHaveAttribute("hidden");
  });

  it("names the logo link and only points the mobile toggle at a panel that exists", () => {
    renderHeader();
    expect(screen.getByRole("link", { name: `${SITE_FLAVOR_CONFIG.name} home` })).toBeTruthy();
    const toggle = screen.getByRole("button", { name: "Toggle navigation" });
    expect(toggle).not.toHaveAttribute("aria-haspopup");
    expect(toggle).not.toHaveAttribute("aria-controls");
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-controls", "mobile-nav");

    const panel = document.getElementById("mobile-nav") as HTMLElement;
    const first = within(panel).getAllByRole("link")[0];
    expect(within(panel).getByRole("link", { current: "page" })).toBe(first);
    first.focus();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(toggle).toHaveFocus();
    expect(document.getElementById("mobile-nav")).toBeNull();
  });
});
