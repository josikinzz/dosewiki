// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { expect, it } from "vitest";
import { ReportProse } from "./ReportProse";

it("renders emphasis and http links and leaves other markup as the author typed it", () => {
  const { container } = render(
    <ReportProse content={"*wow* and **loud** (see https://example.com/a_(b)). [Paper](https://example.com/p.pdf) [bad](javascript:alert(1)) <b>x</b> 2*3*4 * she laughs *"} />,
  );
  expect(container.querySelector("em")).toHaveTextContent("wow");
  expect(container.querySelector("strong")).toHaveTextContent("loud");
  expect(screen.getAllByRole("link").map((link) => link.getAttribute("href"))).toEqual([
    "https://example.com/a_(b)",
    "https://example.com/p.pdf",
  ]);
  expect(container).toHaveTextContent("). Paper [bad](javascript:alert(1)) <b>x</b> 2*3*4 * she laughs *");
});

it("keeps every line when it tightens the opening facts", () => {
  const lines = ["Age: 20", "Weight-120 lbs", "Dosage:", "12 mg 2C-B", "Setting: Home", "I took it at noon and waited."];
  const { container } = render(<ReportProse content={lines.join("\n\n")} />);
  expect([...container.querySelectorAll("p")].map((line) => line.textContent)).toEqual(lines);
  expect(screen.getByText("Age: 20").parentElement).toBe(screen.getByText("Setting: Home").parentElement);
  expect(screen.getByText("Age: 20").parentElement).not.toBe(screen.getByText(lines[5]).parentElement);
});
