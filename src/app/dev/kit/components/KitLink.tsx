import { createContext, useContext, type ComponentProps } from "react";

import { isPlainLeftClick } from "@/utils/navigation";

export const KitNavigation = createContext<((id: string) => void) | null>(null);

export function KitLink({ href, onClick, children, ...props }: ComponentProps<"a"> & { href: `#${string}` }) {
  const jump = useContext(KitNavigation);
  return (
    <a
      {...props}
      href={href}
      onClick={(event) => {
        onClick?.(event);
        if (jump && isPlainLeftClick(event)) {
          event.preventDefault();
          jump(href.slice(1));
        }
      }}
    >
      {children}
    </a>
  );
}
