"use client";

import { createContext, useContext, type ReactNode } from "react";

// Renderers use this small contract on both surfaces. The editor, history,
// review dialog and field data are only needed once a session starts.
type EditSlots = {
  action: ReactNode;
  status?: (variant: "country" | "state" | "city", name: string, state?: string) => ReactNode;
  reference?: (id: string) => ReactNode;
  section?: (name: string) => ReactNode;
  field?: (path: string, value: ReactNode, as?: "span" | "div") => ReactNode;
};

export const Slots = createContext<EditSlots | null>(null);
export const useEditSlots = () => useContext(Slots);

export function ReaderValue({ path, children, as }: {
  path: string; children: ReactNode; as?: "span" | "div";
}) {
  return useEditSlots()?.field?.(path, children, as) ?? children;
}
