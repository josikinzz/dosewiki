// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { AboutEditorTab } from "./AboutEditorTab";

vi.setConfig({ testTimeout: 15_000 });

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

async function openAbout(canApprove = false, submit = async () => Response.json({ proposalId: "proposal-123456" })) {
  const posts: unknown[] = [];
  const dirty = vi.fn();
  vi.stubGlobal("fetch", async (_url: string, init?: RequestInit) => {
    if (init?.method === "POST") {
      posts.push(JSON.parse(String(init.body)));
      return submit();
    }
    return Response.json({ aboutMarkdown: "Published text", aboutSubtitle: "Live subtitle", aggregates: { compoundCount: 42 } });
  });
  render(<AboutEditorTab availableProfiles={[]} canApprove={canApprove} onDirtyChange={dirty} />);
  const source = await screen.findByDisplayValue("Published text");
  fireEvent.change(source, { target: { value: "Draft for {{compoundCount}} substances" } });
  return { source, posts, dirty };
}

it("asks before a keyboard submission, keeps the live diff and prevents repeat submission", async () => {
  const { source, posts, dirty } = await openAbout();
  expect(screen.getByRole("region", { name: "Preview" })).toHaveTextContent("Draft for 42 substances");
  fireEvent.keyDown(source, { key: "s", metaKey: true });
  const dialog = screen.getByRole("dialog", { name: "Submit the About page for review?" });
  expect(posts).toHaveLength(0);
  expect(within(dialog).getByText("Keep editing")).toBeVisible();
  fireEvent.click(within(dialog).getByRole("button", { name: "Submit for review" }));
  await screen.findByText("Submitted for review");
  expect(screen.getByRole("link", { name: /Open #123456/ })).toHaveAttribute("href", "/dev/queue/proposal-123456");
  expect(dirty).toHaveBeenLastCalledWith(false);
  expect(screen.getByRole("button", { name: "Submit for review" })).toBeDisabled();
  expect(screen.getByText(/Against what is live now/)).toBeVisible();
  expect(screen.queryByText(/Changes to propose/)).toBeNull();
  fireEvent.keyDown(source, { key: "s", ctrlKey: true });
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(posts).toHaveLength(1);
  expect(posts[0]).toMatchObject({ baselines: [{ document: { aboutMarkdown: "Published text" } }] });
});

it("keeps typing during direct submission and marks only changes since that snapshot as unsent", async () => {
  let finish!: (value: Response) => void;
  const pending = new Promise<Response>((resolve) => { finish = resolve; });
  const { posts, dirty } = await openAbout(false, () => pending);
  const submit = screen.getByRole("button", { name: "Submit for review" });
  fireEvent.click(submit);
  expect(posts).toHaveLength(1);
  const subtitle = screen.getByLabelText("Subtitle and search description");
  fireEvent.change(subtitle, { target: { value: "Later edits" } });
  finish(Response.json({ proposalId: "proposal-123456" }));
  await screen.findByText("Unsent changes: the subtitle");
  expect(subtitle).toHaveValue("Later edits");
  expect(submit).toBeEnabled();
  expect(dirty).toHaveBeenLastCalledWith(true);
  fireEvent.click(screen.getByText("Discard edits"));
  fireEvent.click(within(screen.getByRole("dialog")).getByText("Discard edits"));
  await waitFor(() => expect(dirty).toHaveBeenLastCalledWith(false));
  expect(screen.getByText("Submitted for review")).toBeVisible();
  expect(subtitle).toHaveValue("Live subtitle");
  expect(screen.getByLabelText("Markdown source")).toHaveValue("Draft for {{compoundCount}} substances");
});

it("preserves admin confirmation and all nine grouped Copy destinations", async () => {
  const { source, posts } = await openAbout(true);
  expect(screen.getByRole("list", { name: "Collaborations" })).toBeVisible();
  expect(screen.getAllByRole("link").filter((link) => link.getAttribute("href")?.startsWith("/dev/copy-studio/about-"))).toHaveLength(9);
  fireEvent.keyDown(source, { key: "s", ctrlKey: true });
  expect(screen.getByRole("dialog", { name: "Publish the About page?" })).toBeVisible();
  expect(posts).toHaveLength(0);
});
