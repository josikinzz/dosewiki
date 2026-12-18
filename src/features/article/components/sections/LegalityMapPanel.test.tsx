// @vitest-environment jsdom
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { ComponentProps } from "react";
import worldMap from "../../../../data/geo/worldMap.generated.json";
import { LegalityMapViewMarkup } from "./LegalitySectionView";
import {
  LegalityDisclosures,
  LegalityRowView as Row,
} from "./LegalitySectionView.client";

// Rows are stateless. The section controller opens them.
function LegalityRowView(props: ComponentProps<typeof Row>) {
  return (
    <LegalityDisclosures>
      <Row {...props} />
    </LegalityDisclosures>
  );
}

beforeEach(() => {
  vi.stubGlobal("matchMedia", () => ({ matches: false }));
  Object.defineProperty(HTMLElement.prototype, "scrollIntoView", {
    configurable: true,
    value: vi.fn(),
  });
});

afterEach(() => {
  window.history.replaceState(null, "", "/");
  vi.unstubAllGlobals();
  Reflect.deleteProperty(HTMLElement.prototype, "scrollIntoView");
});

function renderMap() {
  render(
    <>
      <LegalityMapViewMarkup
        t={(text) => text}
        width={960}
        height={418}
        shapesHref="/maps/world-shapes.svg"
        shapes={[
          {
            key: "ca",
            anchorId: "legality-ca",
            name: "Canada",
            kind: "country",
            tone: "gray",
            status: "Not scheduled",
            shapeId: "c-ca",
          },
        ]}
        legend={[{ tone: "gray", label: "Not scheduled" }]}
      />
      <LegalityRowView
        anchorId="legality-ca"
        name="Canada"
        variant="country"
        statusTone="gray"
        details="Country notes"
      />
    </>,
  );
  return screen.getByRole("button", { name: "Expand map" });
}

it("enlarges the same labeled map, supports zoom, and returns focus on Escape", async () => {
  const user = userEvent.setup();
  const trigger = renderMap();
  await user.click(trigger);
  const dialog = within(screen.getByRole("dialog", { name: "Legality" }));
  expect(dialog.getByText("Nothing on file")).toBeVisible();
  expect(dialog.getByRole("button", { name: "Zoom out" })).toBeDisabled();
  await user.click(dialog.getByRole("button", { name: "Zoom in" }));
  expect(dialog.getByText("150%")).toBeVisible();
  await user.keyboard("{Escape}");
  await waitFor(() => expect(trigger).toHaveFocus());
});

it("opens a country by keyboard and reveals it again from the map at the same hash", async () => {
  const user = userEvent.setup();
  const trigger = renderMap();
  await user.click(trigger);
  const select = screen.getByRole("combobox", { name: "By Country" });
  await user.selectOptions(select, "Canada: Not scheduled");
  await user.tab();
  await user.keyboard("{Enter}");
  const collapse = await screen.findByRole("button", {
    name: "Hide details for Canada",
  });
  await waitFor(() => expect(collapse).toHaveFocus());
  expect(window.location.hash).toBe("#legality-ca");
  await user.click(collapse);
  await user.click(trigger);
  const country = screen
    .getByRole("dialog")
    .querySelector('a[href="#legality-ca"] use');
  if (!country) throw new Error("Missing Canada map link");
  await user.click(country);
  await waitFor(() =>
    expect(
      screen.getByRole("button", { name: "Hide details for Canada" }),
    ).toHaveFocus(),
  );
});

it("keeps the full status and its citation outside the details toggle", async () => {
  const user = userEvent.setup();
  render(
    <LegalityRowView
      name="United Arab Emirates"
      variant="country"
      statusLabel={
        <>
          Restricted <a href="#source">1</a>
        </>
      }
      statusTone="yellow"
      details="Details"
    />,
  );
  const toggle = screen.getByRole("button", {
    name: "Show details for United Arab Emirates",
  });
  const source = screen.getByRole("link", { name: "1" });
  expect(toggle).toHaveAccessibleDescription("Restricted 1");
  expect(toggle).not.toContainElement(source);
  await user.click(source);
  expect(toggle).toHaveAttribute("aria-expanded", "false");
  await user.tab();
  expect(toggle).toHaveFocus();
  await user.keyboard("{Enter}");
  expect(toggle).toHaveFocus();
  expect(screen.getByText("Details")).toBeVisible();
});

it("does not offer a disclosure when the status is the whole entry", () => {
  render(
    <LegalityRowView
      anchorId="legality-ca"
      name="Canada"
      variant="country"
      statusLabel="Not scheduled"
      statusTone="gray"
      hasDetails={false}
      details={null}
    />,
  );
  expect(screen.getByText("Not scheduled")).toBeVisible();
  expect(screen.queryByRole("button")).toBeNull();
  expect(document.getElementById("legality-ca")).toHaveAttribute(
    "tabindex",
    "-1",
  );
});

it("places every US city with a legality entry inside the map", () => {
  const cities = [
    "California/Arcata",
    "California/Berkeley",
    "California/Oakland",
    "California/San Diego",
    "California/San Francisco",
    "California/Santa Cruz",
    "Colorado/Denver",
    "Illinois/Chicago",
    "Massachusetts/Cambridge",
    "Massachusetts/Easthampton",
    "Massachusetts/Medford",
    "Massachusetts/Northampton",
    "Massachusetts/Somerville",
    "Michigan/Ann Arbor",
    "Michigan/Detroit",
    "Michigan/Ferndale",
    "Michigan/Hazel Park",
    "Michigan/Ypsilanti",
    "Minnesota/Minneapolis",
    "Washington/Port Townsend",
    "Washington/Seattle",
    "Wisconsin/Madison",
  ];
  const points: Record<string, number[]> = worldMap.usCities;
  expect(Object.keys(points).sort()).toEqual(cities);
  for (const city of cities) {
    const [x, y] = points[city];
    expect(points[city], city).toHaveLength(2);
    expect(Number.isFinite(x) && x >= 0 && x <= worldMap.width, city).toBe(true);
    expect(Number.isFinite(y) && y >= 0 && y <= worldMap.height, city).toBe(true);
  }
});
