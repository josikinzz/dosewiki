// @vitest-environment jsdom
import { render } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";

const navigation = vi.hoisted(() => ({ pathname: "/", segments: [] as string[] }));
vi.mock("next/navigation", () => ({
  usePathname: () => navigation.pathname,
  useSelectedLayoutSegments: () => navigation.segments,
}));


const { localeNeutralPathname } = await import("./chromePathname");
const { CoreIconSprite } = await import("@/components/common/CoreIconSprite");
const sprite = (await import("@/components/common/iconCoreSprite.generated.json")).default;

beforeEach(() => {
  navigation.pathname = "/";
  navigation.segments = [];
});

it.each([
  ["zh-Hans", "/zh", "/"],
  ["zh-Hans", "/zh/lsd", "/lsd"],
  ["ru", "/ru", "/"],
  ["ru", "/ru/effects/euphoria", "/effects/euphoria"],
])("renders the %s mirror's chrome for %s as the browser's %s", (locale, serverPath, browserPath) => {
  expect(localeNeutralPathname(serverPath, locale)).toBe(browserPath);
  expect(localeNeutralPathname(browserPath, locale)).toBe(browserPath);
});

it("keeps a prefixed path outside a mirror locale", () => {
  expect(localeNeutralPathname("/zh", "en")).toBe("/zh");
  expect(localeNeutralPathname("/zhuzh", "zh-Hans")).toBe("/zhuzh");
});

const symbolCount = (container: HTMLElement) => container.querySelectorAll("symbol").length;
const chromeSymbols = sprite.chrome.match(/<symbol /g)!.length;
const allSymbols = chromeSymbols + sprite.rest.match(/<symbol /g)!.length;

it("inlines the same lean sprite for a mirror home on the server and in the browser", () => {
  navigation.segments = ["zh"];
  navigation.pathname = "/zh";
  const server = render(<CoreIconSprite />);
  expect(symbolCount(server.container)).toBe(chromeSymbols);
  server.unmount();
  navigation.pathname = "/";
  const browser = render(<CoreIconSprite />);
  expect(symbolCount(browser.container)).toBe(chromeSymbols);
});

it("inlines every core symbol away from home and in complete mode", () => {
  navigation.pathname = "/lsd";
  expect(symbolCount(render(<CoreIconSprite />).container)).toBe(allSymbols);
  navigation.pathname = "/";
  expect(symbolCount(render(<CoreIconSprite complete />).container)).toBe(allSymbols);
});

it("mounts the rest of the core sprite when home renders an icon outside the chrome set", async () => {
  const restSlug = sprite.rest.match(/id="(dw-icon-[a-z0-9-]+)"/)![1];
  const { container, findAllByText } = render(
    <>
      <CoreIconSprite />
      <svg><use href={`#${restSlug}`} /></svg>
      <span>ready</span>
    </>,
  );
  await findAllByText("ready");
  await vi.waitFor(() => expect(container.querySelector(`#${restSlug}`)).not.toBeNull());
});
