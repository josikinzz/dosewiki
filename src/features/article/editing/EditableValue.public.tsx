import type { ReactNode } from "react";
import { ReaderValue } from "../EditSlots";

// Strip the staff props here, before a server-rendered passage crosses the
// client boundary. Only its path and already-rendered children are needed.
export default function EditableValue({ path, children, as }: {
  path: string; children: ReactNode; as?: "span" | "div";
}) {
  return <ReaderValue path={path} as={as}>{children}</ReaderValue>;
}
