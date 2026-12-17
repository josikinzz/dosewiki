"use client";

import { createContext, useContext } from "react";

export const LiveSearchQueryContext = createContext<string | null>(null);

export function useLiveSearchQuery(): string | null {
  return useContext(LiveSearchQueryContext);
}
