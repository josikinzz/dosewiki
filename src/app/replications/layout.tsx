import type { ReactNode } from "react";
import { preconnect } from "react-dom";

import { MANAGED_MEDIA_HOST } from "../../../lib/next/r2ImagePolicy";

export default function ReplicationsMediaLayout({ children }: { children: ReactNode }) {
  preconnect(`https://${MANAGED_MEDIA_HOST}`);
  return children;
}
