export function revealEditorElement(editor: HTMLElement | null) {
  const row = editor?.previousElementSibling;
  if (!(row instanceof HTMLButtonElement)) return;
  row.focus({ preventScroll: true });
  row.scrollIntoView?.({ block: "start", inline: "nearest" });
}
