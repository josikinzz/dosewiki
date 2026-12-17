"use client";

import PublicDocumentRuntime from "./PublicDocumentRuntime";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { ThemeProvider } from "@/context/ThemeContext";
import { getInitialAppearance } from "@/theme";
import { isReplicationEmbedPath } from "@server/next/replicationEmbedPolicy";
import { MirrorMessagesProvider } from "@/i18n/MirrorMessagesProvider";
import { UiLocaleProvider, useUiLocale } from "@/i18n/client";

const initialAppearance = getInitialAppearance();

export function DocumentRuntime({ children }: { children: ReactNode }) {
  const embed = isReplicationEmbedPath(usePathname());
  const locale = useUiLocale();
  const content = embed ? children : <PublicDocumentRuntime>{children}</PublicDocumentRuntime>;
  return (
    <ThemeProvider initialColorScheme={initialAppearance.colorScheme}
      initialVisualStyle={initialAppearance.visualStyle} isColorSchemePersistent={!embed}>
      <UiLocaleProvider locale={locale}>
        <MirrorMessagesProvider locale={locale}>{content}</MirrorMessagesProvider>
      </UiLocaleProvider>
    </ThemeProvider>
  );
}
