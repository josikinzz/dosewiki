// @vitest-environment jsdom
import { useRef } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, waitFor } from "@testing-library/react";
import { createEmptyArticle } from "@/data/schema";
import type { SubstanceArticle } from "@/schema";
import { referenceSchema } from "@/schema/substance/shared";
import { useArticleForm, type UseArticleFormReturn } from "@/hooks/useArticleForm";
import { ArticleSectionForm, type SectionFormHandle } from "./ArticleSectionForm";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }), usePathname: () => "/", useSearchParams: () => new URLSearchParams(), useSelectedLayoutSegments: () => [] }));

afterEach(cleanup);

const article: SubstanceArticle = {
  ...createEmptyArticle(),
  title: "Fixture",
  references: Array.from({ length: 4 }, (_, index) => referenceSchema.parse({
    id: index === 2 ? "legacy id" : `ref-${index}`, title: `Source ${index}`, url: `https://example.test/${index}`,
  })),
};

const exposed: { form: UseArticleFormReturn | null; handle: SectionFormHandle | null } = { form: null, handle: null };

function Form({ focusReference, section = "summary" }: { focusReference: number | null; section?: "summary" | "references" }) {
  const form = useArticleForm({ article });
  const handleRef = useRef<SectionFormHandle | null>(null);
  exposed.form = form;
  exposed.handle = handleRef.current;
  return <ArticleSectionForm section={section} article={article} slug="fixture" form={form} handleRef={handleRef} focusReference={focusReference} />;
}

describe("reference deep link", () => {
  it("opens the references list, scrolls to and highlights the target reference, and focuses its first editable field", async () => {
    const scroll = vi.fn();
    HTMLElement.prototype.scrollIntoView = scroll;
    const { container } = render(<Form focusReference={2} />);
    const card = await waitFor(() => {
      const found = container.querySelector<HTMLElement>('[data-reference-index="2"]');
      expect(found?.closest("[hidden]")).toBeNull();
      return found!;
    });
    await waitFor(() => expect(scroll).toHaveBeenCalled());
    expect(scroll.mock.contexts[scroll.mock.contexts.length - 1]).toBe(card);
    expect(card.dataset.highlighted).toBe("true");
    expect(container.querySelector('[data-reference-index="1"]')?.getAttribute("data-highlighted")).toBeNull();
    await waitFor(() => expect(card.contains(document.activeElement)).toBe(true));
    expect((document.activeElement as HTMLInputElement).readOnly).toBe(false);
  });

  it("leaves the references list closed without a target", () => {
    const { container } = render(<Form focusReference={null} />);
    expect(container.querySelector('[data-reference-index="2"]')?.closest("[hidden]")).not.toBeNull();
  });
});

describe("collecting a section draft", () => {
  it("keeps a newly added reference with an unusable id instead of refusing the draft", async () => {
    render(<Form focusReference={null} section="references" />);
    await waitFor(() => expect(exposed.form).not.toBeNull());
    const added = referenceSchema.parse({ id: "draft id", title: "Draft source", url: "https://example.test/draft" });
    exposed.form!.methods.setValue("references", [...article.references, added]);
    const handle = await waitFor(() => { const found = exposed.handle; expect(found).not.toBeNull(); return found!; });
    const next = await handle.collect();
    expect(next.references.map((reference) => reference.id)).toContain("draft id");
  });

  it("still refuses an unsafe source link and points at that reference", async () => {
    const scroll = vi.fn();
    HTMLElement.prototype.scrollIntoView = scroll;
    const { container } = render(<Form focusReference={null} section="references" />);
    await waitFor(() => expect(exposed.form).not.toBeNull());
    const unsafe = referenceSchema.parse({ id: "unsafe", title: "Unsafe source", url: "javascript:alert(1)" });
    exposed.form!.methods.setValue("references", [...article.references, unsafe]);
    const handle = await waitFor(() => { const found = exposed.handle; expect(found).not.toBeNull(); return found!; });
    await expect(handle.collect()).rejects.toThrow('Reference #5 ("Unsafe source"): A source link must be a web address, not a script or data URL.');
    await waitFor(() => expect(container.querySelector('[data-reference-index="4"]')?.getAttribute("data-highlighted")).toBe("true"));
  });
});
