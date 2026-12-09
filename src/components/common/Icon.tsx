"use client";

import { useEffect, useState } from "react";
import { customIcons } from "./customIcons";
import { getIconEntry, loadRemoteIcon, type IconEntry } from "./iconRegistry";
import { getSpriteReference, useIconSpriteAvailable } from "./IconSprite";
import registerEditorIcons from "./iconData.editor";

registerEditorIcons();

export type IconName = string;

interface IconProps {
  icon: IconName;
  className?: string;
  size?: number | string;
}

const CUSTOM_PREFIX = "custom:";

function useIconEntry(icon: string): IconEntry | null | undefined {
  const bundled = getIconEntry(icon);
  const [remote, setRemote] = useState<{ icon: string; entry: IconEntry | null } | null>(null);

  useEffect(() => {
    if (bundled !== undefined || icon.startsWith(CUSTOM_PREFIX)) return;
    let active = true;
    void loadRemoteIcon(icon).then((entry) => {
      if (active) setRemote({ icon, entry });
    });
    return () => {
      active = false;
    };
  }, [icon, bundled]);

  return bundled !== undefined ? bundled : remote?.icon === icon ? remote.entry : undefined;
}

function iconClassName(icon: string, className: string | undefined): string {
  const base = `iconify iconify--${icon.slice(0, icon.indexOf(":"))}`;
  return className ? `${base} ${className}` : base;
}

export function Icon({ icon, className, size = 24 }: IconProps) {
  const spriteAvailable = useIconSpriteAvailable();
  const entry = useIconEntry(icon);

  if (icon.startsWith(CUSTOM_PREFIX)) {
    const CustomIcon = customIcons[icon.slice(CUSTOM_PREFIX.length)];
    if (CustomIcon) {
      return (
        <CustomIcon
          className={className}
          width={size}
          height={size}
          aria-hidden="true"
        />
      );
    }
  }

  const sprite = spriteAvailable ? getSpriteReference(icon) : null;
  if (sprite) {
    return (
      <svg
        xmlns="http://www.w3.org/2000/svg"
        xmlnsXlink="http://www.w3.org/1999/xlink"
        aria-hidden="true"
        role="img"
        className={iconClassName(icon, className)}
        width={size}
        height={size}
        viewBox={sprite.viewBox}
      >
        <use href={`#${sprite.id}`} />
      </svg>
    );
  }

  if (!entry) return <span />;

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      xmlnsXlink="http://www.w3.org/1999/xlink"
      aria-hidden="true"
      role="img"
      className={iconClassName(icon, className)}
      width={size}
      height={size}
      viewBox={entry.viewBox}
      dangerouslySetInnerHTML={{ __html: entry.body }}
    />
  );
}
