"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { useT } from "@/i18n/client";
import {
  appearanceCogButtonClassName,
  AppearanceCogIcon,
  type AppearanceCogButtonProps,
  type AppearanceCogRows,
} from "./AppearanceCogButton";

export type { AppearanceCogRows } from "./AppearanceCogButton";

type AppearanceCogPopoverComponent = typeof import("./AppearanceCogPopover").AppearanceCogPopover;

let loadedPopover: AppearanceCogPopoverComponent | null = null;
let popoverRequest: Promise<AppearanceCogPopoverComponent> | null = null;

function loadPopover(): Promise<AppearanceCogPopoverComponent> {
  popoverRequest ??= import("./AppearanceCogPopover").then(
    (module) => {
      loadedPopover = module.AppearanceCogPopover;
      return module.AppearanceCogPopover;
    },
    (error: unknown) => {
      popoverRequest = null;
      throw error;
    },
  );
  return popoverRequest;
}

interface MountedPopover {
  Component: AppearanceCogPopoverComponent;
  openOnMount: boolean;
  focusOnMount: boolean;
}

export function AppearanceCog(props: AppearanceCogRows & AppearanceCogButtonProps) {
  const { className, iconSize = 28, showColorScheme, showSurface, showAccent, showFont, showMoreSettings } = props;
  const t = useT();
  const buttonRef = useRef<HTMLButtonElement>(null);
  const openRequestedRef = useRef(false);
  const [mounted, setMounted] = useState<MountedPopover | null>(null);

  const mountPopover = useCallback((Component: AppearanceCogPopoverComponent) => {
    setMounted((current) =>
      current ?? {
        Component,
        openOnMount: openRequestedRef.current,
        focusOnMount:
          buttonRef.current !== null && buttonRef.current === document.activeElement,
      },
    );
  }, []);

  const preloadPopover = useCallback(() => {
    if (loadedPopover) {
      mountPopover(loadedPopover);
      return;
    }
    loadPopover().then(mountPopover, () => {
      openRequestedRef.current = false;
    });
  }, [mountPopover]);

  useEffect(() => {
    if (loadedPopover) {
      mountPopover(loadedPopover);
      return;
    }
    if (typeof window.requestIdleCallback === "function") {
      const handle = window.requestIdleCallback(preloadPopover, { timeout: 4000 });
      return () => window.cancelIdleCallback(handle);
    }
    const handle = window.setTimeout(preloadPopover, 1500);
    return () => window.clearTimeout(handle);
  }, [mountPopover, preloadPopover]);

  if (!showColorScheme && !showSurface && !showAccent && !showFont && !showMoreSettings) {
    return null;
  }

  if (mounted) {
    const { Component, openOnMount, focusOnMount } = mounted;
    return (
      <Component
        {...props}
        iconSize={iconSize}
        openOnMount={openOnMount}
        focusOnMount={focusOnMount}
      />
    );
  }

  return (
    <button
      type="button"
      ref={buttonRef}
      aria-label={t("Appearance settings")}
      title={t("Appearance settings")}
      aria-haspopup="dialog"
      aria-expanded={false}
      data-state="closed"
      data-appearance-cog=""
      onPointerEnter={preloadPopover}
      onPointerDown={(event) => {
        if (event.button === 0) {
          openRequestedRef.current = true;
        }
        preloadPopover();
      }}
      onPointerCancel={() => {
        openRequestedRef.current = false;
      }}
      onPointerLeave={() => {
        openRequestedRef.current = false;
      }}
      onFocus={preloadPopover}
      onClick={() => {
        openRequestedRef.current = true;
        preloadPopover();
      }}
      className={appearanceCogButtonClassName(className)}
    >
      <AppearanceCogIcon iconSize={iconSize} />
    </button>
  );
}
