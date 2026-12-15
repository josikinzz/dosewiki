import fs from "node:fs";
import path from "node:path";

export function isEditorOnly(resource) {
  const file = resource.replaceAll("\\", "/");
  if (/\.public\.[cm]?[jt]sx?$/.test(file)) return false;
  return (
    /\.editor\.[cm]?[jt]sx?$/.test(file) ||
    /\/src\/features\/dev\//.test(file) ||
    /\/src\/features\/replications\/viewer\/editor\//.test(file) ||
    /\/src\/features\/contextual-editing\/(?!context\.tsx$)/.test(file) ||
    /\/src\/features\/[^/]+\/editing\/(?!index\.ts$|ArticleEditContext\.tsx$)/.test(
      file,
    ) ||
    /\/src\/features\/editor-launcher\/(?:EditorLauncherSession|EditorLauncherMenu)/.test(
      file,
    )
  );
}

export function isDataBrowserClient(resource) {
  const file = resource.replaceAll("\\", "/");
  return /\/node_modules\/(?:pg|pg-pool|pg-protocol|pg-cloudflare)\//.test(file);
}

export default function publicEditorBoundary(source) {
  const file = this.resourcePath.replaceAll("\\", "/");
  const options = this.getOptions();
  if (
    /\/src\/app\/(?:dev|review)\/(?:.*\/)?(?:page|layout|loading)\.tsx$/.test(
      file,
    )
  ) {
    this._module.buildInfo.publicEditorReplacement = true;
    if (file.endsWith("/layout.tsx"))
      return "export default function PublicLayout({children}) { return children; }";
    return 'import { notFound } from "next/navigation"; export default function UnavailableEditorPage() { notFound(); }';
  }
  if (/\.editor\.tsx$/.test(file)) {
    this._module.buildInfo.publicEditorReplacement = true;
    const publicFile = this.resourcePath.replace(
      /\.editor\.tsx$/,
      ".public.tsx",
    );
    this.addMissingDependency(publicFile);
    if (fs.existsSync(publicFile)) {
      this.addDependency(publicFile);
      const target = JSON.stringify(`./${path.basename(publicFile)}`);
      return `export { default } from ${target}; export * from ${target};`;
    }
    return "export default function PublicEditorBoundary() { return null; }";
  }
  if (
    /\/src\/features\/article\/editing\/Editable(?:Value|Slot)\.tsx$/.test(file)
  ) {
    this._module.buildInfo.publicEditorReplacement = true;
    return file.endsWith("/EditableValue.tsx")
      ? 'export { default as EditableValue } from "./EditableValue.public";'
      : "export function EditableSlot() { return null; }";
  }
  if (options.client && isEditorOnly(file)) {
    throw new Error(
      `Editor-only module reached the public browser build: ${file}. Import a default-export *.editor.tsx bridge from the public renderer instead.`,
    );
  }
  return source;
}
