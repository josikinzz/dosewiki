import iconData from "./iconData.generated.json";

export type IconEntry = {
  body: string;
  viewBox: string;
};

type IconDimensions = {
  left?: number;
  top?: number;
  width?: number;
  height?: number;
};

export type IconCollection = IconDimensions & {
  prefix: string;
  icons: Record<string, IconDimensions & { body: string }>;
  aliases?: Record<string, { parent: string }>;
};

const ICON_NAME_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*:[a-z0-9]+(?:-[a-z0-9]+)*$/;
const REMOTE_SVG_PATTERN = /^<svg\b[^>]*\bviewBox="([^"]+)"[^>]*>([\s\S]*)<\/svg>$/;
const REMOTE_ICON_ORIGIN = "https://api.iconify.design";

const entries = new Map<string, IconEntry | null>();
const pending = new Map<string, Promise<IconEntry | null>>();

function viewBoxOf(icon: IconDimensions, collection: IconDimensions): string {
  return [
    icon.left ?? collection.left ?? 0,
    icon.top ?? collection.top ?? 0,
    icon.width ?? collection.width ?? 16,
    icon.height ?? collection.height ?? 16,
  ].join(" ");
}

export function registerIconCollections(collections: readonly IconCollection[]): void {
  for (const collection of collections) {
    const resolve = (name: string, depth = 0): IconEntry | undefined => {
      const icon = collection.icons[name];
      if (icon) return { body: icon.body, viewBox: viewBoxOf(icon, collection) };
      const parent = collection.aliases?.[name]?.parent;
      return parent && depth < 8 ? resolve(parent, depth + 1) : undefined;
    };
    for (const name of [...Object.keys(collection.icons), ...Object.keys(collection.aliases ?? {})]) {
      const entry = resolve(name);
      if (entry) entries.set(`${collection.prefix}:${name}`, entry);
    }
  }
}

registerIconCollections(iconData.collections as unknown as IconCollection[]);

export function getIconEntry(name: string): IconEntry | null | undefined {
  return entries.get(name);
}

export function loadRemoteIcon(name: string): Promise<IconEntry | null> {
  const known = entries.get(name);
  if (known !== undefined) return Promise.resolve(known);
  if (!ICON_NAME_PATTERN.test(name)) return Promise.resolve(null);
  const existing = pending.get(name);
  if (existing) return existing;
  const request = fetch(`${REMOTE_ICON_ORIGIN}/${name.replace(":", "/")}.svg`)
    .then((response) => (response.ok ? response.text() : ""))
    .then((svg) => {
      const match = REMOTE_SVG_PATTERN.exec(svg.trim());
      const entry = match ? { viewBox: match[1], body: match[2] } : null;
      entries.set(name, entry);
      return entry;
    })
    .catch(() => null)
    .finally(() => pending.delete(name));
  pending.set(name, request);
  return request;
}
