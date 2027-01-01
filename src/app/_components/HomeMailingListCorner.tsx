"use client";

import { useContext } from "react";
import { EditorLauncherEligibilityContext } from "@/features/editor-launcher/context";
import { MailingListInvite } from "./MailingListInvite";

export function HomeMailingListCorner() {
  const hasEditorLauncher = useContext(EditorLauncherEligibilityContext);

  return hasEditorLauncher ? null : (
    <MailingListInvite className="theme-home-corner-widget fixed bottom-[max(0.5rem,env(safe-area-inset-bottom))] right-[max(0.5rem,env(safe-area-inset-right))] z-20 sm:bottom-[max(0.75rem,env(safe-area-inset-bottom))] sm:right-[max(0.75rem,env(safe-area-inset-right))]" />
  );
}
