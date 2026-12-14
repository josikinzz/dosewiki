"use client";

import { useCallback, useEffect, useState } from "react";
import type { ParentCategoryConfig } from "./effectsIndexConfig";

export interface ExportParentCategory
  extends Omit<ParentCategoryConfig, "subcategories"> {
  /** Only the subcategories that list effects, already resolved. */
  subcategories: { title?: string; effects: { name: string }[] }[];
  totalEffects: number;
}

export interface ExportFlatCategory {
  key: string;
  title: string;
  effects: { name: string }[];
}

async function writeToClipboard(text: string) {
  if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(text);
    return true;
  }

  if (typeof document === "undefined") {
    return false;
  }

  const textarea = document.createElement("textarea");
  textarea.value = text;
  textarea.setAttribute("readonly", "");
  textarea.style.position = "absolute";
  textarea.style.left = "-9999px";
  document.body.appendChild(textarea);

  const selection = document.getSelection?.();
  const previousRange = selection && selection.rangeCount > 0 ? selection.getRangeAt(0) : null;
  textarea.select();

  let successful = false;
  try {
    successful = document.execCommand("copy");
  } catch {
    successful = false;
  }

  document.body.removeChild(textarea);
  if (selection) {
    selection.removeAllRanges();
    if (previousRange) {
      selection.addRange(previousRange);
    }
  }
  return successful;
}

export type CategoryCopyState = "idle" | "copied" | "error";

export function useEffectCategoryExport() {
  const [copyResult, setCopyResult] = useState<{ key: string; state: Exclude<CategoryCopyState, "idle"> } | null>(null);

  useEffect(() => {
    if (!copyResult) return;
    const timeout = window.setTimeout(() => setCopyResult(null), 2000);
    return () => window.clearTimeout(timeout);
  }, [copyResult]);

  const copyText = useCallback(async (key: string, text: string) => {
    let copied = false;
    try {
      copied = await writeToClipboard(text);
    } catch {
      copied = false;
    }
    setCopyResult({ key, state: copied ? "copied" : "error" });
  }, []);

  const copyStateFor = useCallback(
    (key: string): CategoryCopyState => (copyResult?.key === key ? copyResult.state : "idle"),
    [copyResult],
  );

  const getParentCategorySections = useCallback(
    (category: ExportParentCategory) =>
      category.subcategories
        .map((subcategory) => ({
          title: subcategory.title,
          effects: subcategory.effects,
        }))
        .filter((section) => section.effects.length > 0),
    [],
  );

  const buildMarkdownForParentCategory = useCallback(
    (category: ExportParentCategory) => {
      const lines: string[] = [`### ${category.title}`];
      const sections = getParentCategorySections(category);
      if (sections.length > 0) {
        sections.forEach((section) => {
          lines.push("");
          if (section.title) lines.push(`#### ${section.title}`);
          section.effects.forEach((effect) => lines.push(`- ${effect.name}`));
        });
      } else {
        lines.push("", "- _No effects_");
      }
      return lines.join("\n");
    },
    [getParentCategorySections],
  );

  const handleCopyParentCategory = useCallback(
    (category: ExportParentCategory) => copyText(category.key, buildMarkdownForParentCategory(category)),
    [buildMarkdownForParentCategory, copyText],
  );

  const handleCopyFlatCategory = useCallback(async (category: ExportFlatCategory) => {
    const lines: string[] = [`### ${category.title}`];
    if (category.effects.length > 0) {
      lines.push("");
      category.effects.forEach((effect) => lines.push(`- ${effect.name}`));
    } else {
      lines.push("", "- _No effects_");
    }

    await copyText(category.key, lines.join("\n"));
  }, [copyText]);

  return { copyStateFor, handleCopyFlatCategory, handleCopyParentCategory };
}
