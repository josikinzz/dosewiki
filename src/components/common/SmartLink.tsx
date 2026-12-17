"use client";

import Link, { useLinkStatus } from "next/link";
import { useUiLocale } from "@/i18n/client";
import { readerHref } from "@/utils/readerNavigation";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime";
import {
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ComponentProps,
  type FocusEvent,
  type MouseEvent,
  type PointerEvent,
  type Ref,
} from "react";

export type NavigationTransitionId = symbol;
const pendingNavigations = new Set<NavigationTransitionId>();
const pendingListeners = new Set<() => void>();

function subscribeToPendingNavigation(listener: () => void): () => void {
  pendingListeners.add(listener);
  return () => pendingListeners.delete(listener);
}

function readPendingNavigation(): boolean {
  return pendingNavigations.size > 0;
}

function emitPendingNavigationChange() {
  for (const listener of pendingListeners) listener();
}

export function beginPendingNavigation(): NavigationTransitionId {
  const id = Symbol("pending-navigation");
  pendingNavigations.add(id);
  emitPendingNavigationChange();
  return id;
}

export function finishPendingNavigation(id: NavigationTransitionId): void {
  if (!pendingNavigations.delete(id)) return;
  emitPendingNavigationChange();
}

export function useNavigationPending(): boolean {
  return useSyncExternalStore(
    subscribeToPendingNavigation,
    readPendingNavigation,
    () => false,
  );
}

function PendingBeacon({ anchorRef }: { anchorRef: React.RefObject<HTMLAnchorElement | null> }) {
  const { pending } = useLinkStatus();

  useLayoutEffect(() => {
    if (!pending) return;
    anchorRef.current?.setAttribute("data-nav-pending", "true");
    const transitionId = beginPendingNavigation();
    return () => {
      anchorRef.current?.removeAttribute("data-nav-pending");
      finishPendingNavigation(transitionId);
    };
  }, [pending, anchorRef]);

  return null;
}

export type SmartLinkProps = Omit<ComponentProps<typeof Link>, "prefetch">;

const HOVER_PREFETCH_DWELL_MS = 80;
const INTENT_PREFETCH_TTL_MS = 60_000;
const INTENT_PREFETCH_LIMIT = 256;
const intentPrefetchedAt = new Map<string, number>();

function claimIntentPrefetch(href: string): boolean {
  const now = Date.now();
  const previous = intentPrefetchedAt.get(href);
  if (previous !== undefined && now - previous < INTENT_PREFETCH_TTL_MS) return false;
  intentPrefetchedAt.delete(href);
  intentPrefetchedAt.set(href, now);
  if (intentPrefetchedAt.size > INTENT_PREFETCH_LIMIT) {
    const oldest = intentPrefetchedAt.keys().next();
    if (!oldest.done) intentPrefetchedAt.delete(oldest.value);
  }
  return true;
}

function canIntentPrefetch(href: SmartLinkProps["href"]): href is string {
  if (typeof href !== "string" || !href.startsWith("/")) return false;
  const connection = (
    navigator as Navigator & { connection?: { saveData?: boolean } }
  ).connection;
  return connection?.saveData !== true;
}

function useReaderHref(href: SmartLinkProps["href"]) {
  const locale = useUiLocale();
  if (typeof href === "string") return readerHref(href, locale);
  if (!href.pathname || href.protocol || href.host || href.hostname) return href;
  const pathname = readerHref(href.pathname, locale);
  return pathname === href.pathname ? href : { ...href, pathname };
}

export function ReaderAnchor({ href, children, ...props }: ComponentProps<"a">) {
  const locale = useUiLocale();
  return <a {...props} href={href && readerHref(href, locale)}>{children}</a>;
}

export function ReaderLink({ href, ...props }: ComponentProps<typeof Link>) {
  return <Link prefetch={false} {...props} href={useReaderHref(href)} />;
}

export function SmartLink({
  href: destination,
  children,
  onPointerEnter,
  onPointerLeave,
  onPointerDown,
  onClick,
  onFocus,
  ref,
  ...rest
}: SmartLinkProps) {
  const href = useReaderHref(destination);
  const router = useContext(AppRouterContext);
  const anchorRef = useRef<HTMLAnchorElement | null>(null);
  const [tracksPending, setTracksPending] = useState(false);
  const dwellTimerRef = useRef<number | null>(null);

  const cancelDwell = useCallback(() => {
    if (dwellTimerRef.current === null) return;
    window.clearTimeout(dwellTimerRef.current);
    dwellTimerRef.current = null;
  }, []);

  useEffect(() => cancelDwell, [cancelDwell]);

  const setAnchor = useCallback(
    (node: HTMLAnchorElement | null) => {
      anchorRef.current = node;
      const forwarded = ref as Ref<HTMLAnchorElement> | undefined;
      if (typeof forwarded === "function") forwarded(node);
      else if (forwarded) forwarded.current = node;
    },
    [ref],
  );

  const prefetchOnIntent = useCallback(() => {
    if (router && canIntentPrefetch(href) && claimIntentPrefetch(href)) router.prefetch(href);
  }, [href, router]);

  const handlePointerEnter = useCallback(
    (event: PointerEvent<HTMLAnchorElement>) => {
      onPointerEnter?.(event);
      if (event.pointerType !== "mouse" && event.pointerType !== "pen") return;
      cancelDwell();
      dwellTimerRef.current = window.setTimeout(() => {
        dwellTimerRef.current = null;
        prefetchOnIntent();
      }, HOVER_PREFETCH_DWELL_MS);
    },
    [cancelDwell, onPointerEnter, prefetchOnIntent],
  );

  const handlePointerLeave = useCallback(
    (event: PointerEvent<HTMLAnchorElement>) => {
      onPointerLeave?.(event);
      cancelDwell();
    },
    [cancelDwell, onPointerLeave],
  );

  // No prefetch here. The click follows within about 100 ms, before a
  // prefetch could finish, and Next starts its own request for a route whose
  // prefetch is still pending, so a pointerdown prefetch downloads the page
  // twice.
  const handlePointerDown = useCallback(
    (event: PointerEvent<HTMLAnchorElement>) => {
      onPointerDown?.(event);
      cancelDwell();
      setTracksPending(true);
    },
    [cancelDwell, onPointerDown],
  );

  const handleClick = useCallback(
    (event: MouseEvent<HTMLAnchorElement>) => {
      setTracksPending(true);
      onClick?.(event);
    },
    [onClick],
  );

  // Only keyboard focus counts as intent. A press also focuses the link, and
  // a prefetch started then has the same race as one on pointerdown.
  const handleFocus = useCallback(
    (event: FocusEvent<HTMLAnchorElement>) => {
      onFocus?.(event);
      if (event.currentTarget.matches(":focus-visible")) prefetchOnIntent();
    },
    [onFocus, prefetchOnIntent],
  );

  return (
    <Link
      {...rest}
      href={href}
      prefetch={false}
      data-smart-link=""
      ref={setAnchor}
      onPointerEnter={handlePointerEnter}
      onPointerLeave={handlePointerLeave}
      onPointerDown={handlePointerDown}
      onClick={handleClick}
      onFocus={handleFocus}
    >
      {children}
      {tracksPending ? <PendingBeacon anchorRef={anchorRef} /> : null}
    </Link>
  );
}
