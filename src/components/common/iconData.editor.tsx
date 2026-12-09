import { registerIconCollections, type IconCollection } from "./iconRegistry";
import iconData from "./iconData.editor.generated.json";

export default function registerEditorIcons(): void {
  registerIconCollections(iconData.collections as unknown as IconCollection[]);
}
