"use client";

import type { ReactNode } from "react";
import messages from "./packs/pt.core.generated.json";
import catalogDigests from "./catalogDigests.generated.json";
import { UiMessagesProvider } from "./client";

export default function PortugueseMessagesProvider({ children }: { children: ReactNode }) {
  return <UiMessagesProvider messages={messages}><meta name="dosewiki-translation-catalog" content={(catalogDigests as Record<string, string>).pt} />{children}</UiMessagesProvider>;
}
