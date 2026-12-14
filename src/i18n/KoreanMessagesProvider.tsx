"use client";

import type { ReactNode } from "react";
import messages from "./packs/ko.core.generated.json";
import catalogDigests from "./catalogDigests.generated.json";
import { UiMessagesProvider } from "./client";

export default function KoreanMessagesProvider({ children }: { children: ReactNode }) {
  return <UiMessagesProvider messages={messages}><meta name="dosewiki-translation-catalog" content={(catalogDigests as Record<string, string>).ko} />{children}</UiMessagesProvider>;
}
