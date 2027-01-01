import { PropsWithChildren } from "react";

interface ListProps {
  ordered?: boolean;
}

export function List({ ordered = false, children }: PropsWithChildren<ListProps>) {
  const Component = ordered ? "ol" : "ul";

  return (
    <Component className={`${ordered ? "list-decimal" : "list-disc"} type-supporting-copy theme-text-secondary my-4 list-outside space-y-2 ps-6 marker:text-[var(--theme-accent-strong)]`}>
      {children}
    </Component>
  );
}

export function ListItem({ children }: PropsWithChildren) {
  return (
    <li className="leading-[1.72]">
      {children}
    </li>
  );
}
