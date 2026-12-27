"use client";

import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ComponentType,
} from "react";
import { createPortal } from "react-dom";

import { Icon } from "@/components/common/Icon";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { StatusState } from "@/components/ui/surface";
import { TOUCH_ICON } from "@/components/ui/touchTargets";
import { cn } from "@/lib/utils";
import { useT } from "@/i18n/client";
import type { ReplicationViewerOverlayProps } from "../viewer/ReplicationViewerOverlay";

type ViewerComponent = ComponentType<ReplicationViewerOverlayProps>;

export type LazyReplicationViewerOverlayProps = ReplicationViewerOverlayProps & {
  resolveCollection?: () => Promise<ReplicationViewerOverlayProps["collection"]>;
};

export function LazyReplicationViewerOverlay(
  props: LazyReplicationViewerOverlayProps,
) {
  const {
    open,
    onOpenChange,
    resolveCollection,
    collectionPending,
    ...viewerProps
  } = props;
  const t = useT();
  const loadingTitleId = useId();
  const loadingDescId = useId();
  const openerRef = useRef<HTMLElement | null>(null);
  const [Viewer, setViewer] = useState<ViewerComponent | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [resolvedCollection, setResolvedCollection] = useState<ReplicationViewerOverlayProps["collection"] | null>(null);

  useLayoutEffect(() => {
    if (!open) return;
    const activeElement = document.activeElement;
    openerRef.current =
      activeElement instanceof HTMLElement && activeElement !== document.body
        ? activeElement
        : null;

    return () => {
      const opener = openerRef.current;
      openerRef.current = null;
      if (!opener?.isConnected) return;
      window.requestAnimationFrame(() => {
        if (opener.isConnected) opener.focus({ preventScroll: true });
      });
    };
  }, [open]);

  useEffect(() => {
    if (!open || (Viewer && (!resolveCollection || resolvedCollection))) return;
    let current = true;
    setLoadError(false);
    void Promise.all([
      import("../viewer/ReplicationViewerOverlay"),
      resolveCollection ? resolveCollection() : Promise.resolve(null),
    ]).then(([module, collection]) => {
      if (!current) return;
      setResolvedCollection(collection);
      setViewer(() => module.ReplicationViewerOverlay);
    }).catch(() => {
      if (current) setLoadError(true);
    });
    return () => {
      current = false;
    };
  }, [loadAttempt, open, Viewer, resolveCollection, resolvedCollection]);

  const isLoadingViewer = open && !loadError && !(Viewer && (!resolveCollection || resolvedCollection));

  useEffect(() => {
    if (!isLoadingViewer) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      onOpenChange(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isLoadingViewer, onOpenChange]);

  const retry = useCallback(() => {
    setLoadError(false);
    setLoadAttempt((attempt) => attempt + 1);
  }, []);

  if (!open) return null;
  if (Viewer && (!resolveCollection || resolvedCollection)) {
    const collection = resolvedCollection ?? props.collection;
    if (collection.groups.some((group) => group.items.some((item) => item.replication.slug === props.initialSlug))) {
      return (
        <Viewer
          {...viewerProps}
          collection={collection}
          collectionPending={collectionPending}
          open={open}
          onOpenChange={onOpenChange}
        />
      );
    }
    return (
      <Dialog open onOpenChange={onOpenChange}>
        <DialogContent showClose={false}>
          <DialogHeader>
            <DialogTitle>{t("Replication viewer")}</DialogTitle>
            <DialogDescription>{t("The linked replication is no longer available in this collection.")}</DialogDescription>
          </DialogHeader>
          <Button variant="outline" onClick={() => onOpenChange(false)}>{t("Close")}</Button>
        </DialogContent>
      </Dialog>
    );
  }

  if (loadError) {
    return (
      <Dialog open onOpenChange={onOpenChange}>
        <DialogContent aria-modal="true" showClose>
          <DialogHeader>
            <DialogTitle>{t("Replication viewer")}</DialogTitle>
            <DialogDescription>
              {t("The replication viewer could not be loaded.")}
            </DialogDescription>
          </DialogHeader>
          <StatusState
            role="alert"
            tone="danger"
            padding="md"
            radius="lg"
          >
            {t("Check your connection, then try again or close the viewer.")}
          </StatusState>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              {t("Close")}
            </Button>
            <Button type="button" onClick={retry}>
              {t("Try again")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    );
  }

  // Avoid mounting a transient Radix <Dialog> before <Viewer>'s own <Dialog>,
  // which triggers two extra full-DOM RemoveScroll / body pointer-events cascades.
  const loadingOverlay = (
    <>
      <div
        aria-hidden="true"
        className="theme-scrim fixed inset-0 z-50"
        onClick={() => onOpenChange(false)}
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={loadingTitleId}
        aria-describedby={loadingDescId}
        className="theme-overlay-surface fixed left-[50%] top-[50%] z-50 grid max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-lg translate-x-[-50%] translate-y-[-50%] gap-4 overflow-y-auto rounded-card border p-6"
      >
        <DialogHeader>
          <h2
            id={loadingTitleId}
            className="text-lg font-semibold leading-[var(--type-leading-heading)] tracking-tight"
          >
            {t("Replication viewer")}
          </h2>
          <p id={loadingDescId} className="theme-text-muted text-sm">
            {t("Loading replication viewer…")}
          </p>
        </DialogHeader>
        <StatusState
          role="status"
          tone="neutral"
          padding="md"
          radius="lg"
        >
          {t("Loading the selected work…")}
        </StatusState>
        <button
          type="button"
          onClick={() => onOpenChange(false)}
          className={cn(
            "theme-focus-ring theme-icon-button absolute end-3 top-3 grid size-8 place-items-center rounded-control transition-colors disabled:pointer-events-none",
            TOUCH_ICON,
          )}
        >
          <Icon icon="lucide:x" size={16} />
          <span className="sr-only">{t("Close")}</span>
        </button>
      </div>
    </>
  );

  return typeof document !== "undefined"
    ? createPortal(loadingOverlay, document.body)
    : loadingOverlay;
}
