export interface IndexCopySection {
  title?: string;
  items: readonly string[];
}

export function indexListMarkdown(title: string, sections: readonly IndexCopySection[]) {
  const lines = [`### ${title}`];
  for (const section of sections) {
    if (!section.items.length) continue;
    lines.push("");
    if (section.title) lines.push(`#### ${section.title}`);
    for (const item of section.items) lines.push(`- ${item}`);
  }
  return lines.join("\n");
}

export async function copyIndexList(text: string): Promise<boolean> {
  if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(text);
    return true;
  }

  // Non-secure origins can still support copy. Leave keyboard focus in the menu.
  const textarea = document.createElement("textarea");
  textarea.value = text;
  textarea.readOnly = true;
  textarea.style.cssText = "position:fixed;inset-inline-start:-9999px";
  const focused = document.activeElement;
  const selection = document.getSelection();
  const range = selection?.rangeCount ? selection.getRangeAt(0) : null;
  document.body.appendChild(textarea);
  try {
    textarea.select();
    return document.execCommand("copy");
  } finally {
    textarea.remove();
    if (focused instanceof HTMLElement) focused.focus({ preventScroll: true });
    if (selection && range) {
      selection.removeAllRanges();
      selection.addRange(range);
    }
  }
}
