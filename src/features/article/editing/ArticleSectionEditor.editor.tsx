"use client";

import { createContext, useContext } from "react";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/common/Icon";
import { ARTICLE_SECTION_LABELS, type ArticleEditorSection } from "./ArticleSectionForm";

export const ArticleSectionEditorContext = createContext<((section: ArticleEditorSection) => void) | null>(null);
export default function ArticleSectionEditor({ section, labeled }: { section: ArticleEditorSection; labeled?: boolean }) {
  const open = useContext(ArticleSectionEditorContext);
  if (!open) return null;
  const name = ARTICLE_SECTION_LABELS[section];
  const label = `Edit ${name.toLowerCase()}`;
  return (
    <Button type="button" variant="ghost" size="sm" className="theme-accent-heading"
      aria-label={label} title={label} onClick={() => open(section)}>
      <Icon icon="lucide:plus" size={14} />
      {labeled ? name : "Add information"}
    </Button>
  );
}
