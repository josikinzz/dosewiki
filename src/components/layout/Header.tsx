import { SmartLink } from "../common/SmartLink";
import { useCallback, useEffect, useRef, useState } from "react";
import type { FocusEvent as ReactFocusEvent, KeyboardEvent as ReactKeyboardEvent } from "react";
import { DoseWikiLogo } from "../common/DoseWikiLogo";
import { GlobalSearch } from "../common/GlobalSearch";
import { Icon } from "../common/Icon";
import { SiteWordmark } from "../common/SiteWordmark";
import { SiteVersionBadge } from "../common/SiteVersionBadge";
import { AppearanceControls } from "@/features/appearance/AppearanceControls";
import type {
  AppView,
  RouteChromeModel,
  RouteChromeNavChild,
  RouteChromeNavItem,
} from "../../types/navigation";
import { Button } from "@/components/ui/button";
import { icons } from "@/utils/iconNames";
import { resolveRouteChromeIcon } from "@/utils/routeChromeIcons";
import { useT } from "@/i18n/client";
import { SITE_FLAVOR_CONFIG } from "@/config/siteFlavor";

function NavChildLink({
  child,
  className,
  onSelect,
}: {
  child: RouteChromeNavChild;
  className: string;
  onSelect: () => void;
}) {
  const t = useT();
  const label = t(child.label);
  const body = (
    <>
      <span>{label}</span>
      {child.external && (
        <Icon
          icon={icons.externalLink}
          size={14}
          className="theme-header-nav-icon ms-auto shrink-0 opacity-70"
        />
      )}
    </>
  );

  if (child.external) {
    return (
      <a
        href={child.href}
        target="_blank"
        rel="noreferrer noopener"
        className={className}
        aria-label={t("{{label}} (opens in a new tab)", { label })}
        onClick={onSelect}
      >
        {body}
      </a>
    );
  }


  return (
    <SmartLink
      href={child.href}
      className={className}
      onClick={onSelect}
    >
      {body}
    </SmartLink>
  );
}

const DESKTOP_SUBMENU_LINK_CLASS =
  "theme-header-nav-link theme-focus-ring flex min-h-10 items-center gap-2 rounded-control border border-transparent px-3 py-2 text-sm font-medium";

const DESKTOP_NAV_LINK_CLASS =
  "theme-header-nav-link theme-focus-ring relative flex min-h-11 items-center gap-2.5 rounded-full border border-transparent px-3 py-2 text-sm font-medium";

const NAV_PANEL_CLASS =
  "theme-overlay-surface theme-mobile-nav-panel theme-overlay-enter absolute top-[calc(100%+0.5rem)] rounded-card border p-2 shadow-[var(--theme-elevation-xl)] backdrop-blur-[var(--frost-blur)]";

const CHROME_ICON_SIZE = 20;

const CHEVRON_TRANSITION_CLASS =
  "transition-transform duration-fast ease-out motion-reduce:transition-none";

const DESKTOP_DISCLOSURE_CLASS =
  "theme-header-nav-link theme-focus-ring -ms-1.5 flex h-11 w-9 shrink-0 items-center justify-center rounded-full border border-transparent";

function DesktopNavItem({
  item,
  className,
  align,
  isOpen,
  onOpenChange,
}: {
  item: RouteChromeNavItem;
  className: string;
  align: "left" | "right";
  isOpen: boolean;
  onOpenChange: (id: string | null) => void;
}) {
  const t = useT();
  const navIcon = resolveRouteChromeIcon(item.icon);
  const chevronRef = useRef<HTMLButtonElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const pendingFocusRef = useRef<"first" | "last" | null>(null);
  const submenu = item.submenu;

  const menuLinks = useCallback(
    () =>
      Array.from(panelRef.current?.querySelectorAll<HTMLAnchorElement>("a[href]") ?? []),
    [],
  );

  const focusAt = useCallback(
    (index: number) => {
      const links = menuLinks();
      if (links.length === 0) {
        return;
      }
      links[((index % links.length) + links.length) % links.length]?.focus();
    },
    [menuLinks],
  );

  useEffect(() => {
    if (!isOpen || pendingFocusRef.current === null) {
      return;
    }
    const links = menuLinks();
    (pendingFocusRef.current === "first" ? links[0] : links[links.length - 1])?.focus();
    pendingFocusRef.current = null;
  }, [isOpen, menuLinks]);

  if (!submenu) {
    return (
      <SmartLink
        href={item.href}
        scroll={false}
        data-active={item.active}
        className={className}
        aria-current={item.active ? "page" : undefined}
      >
        <Icon icon={navIcon} size={CHROME_ICON_SIZE} className="theme-header-nav-icon shrink-0" />
        <span>{t(item.label)}</span>
      </SmartLink>
    );
  }

  const panelId = `header-nav-${item.id}-menu`;

  const openAt = (edge: "first" | "last") => {
    if (isOpen) {
      focusAt(edge === "first" ? 0 : menuLinks().length - 1);
      return;
    }
    pendingFocusRef.current = edge;
    onOpenChange(item.id);
  };

  const close = (returnFocus: boolean) => {
    onOpenChange(null);
    if (returnFocus) {
      chevronRef.current?.focus();
    }
  };

  const handleEscape = (
    event: ReactKeyboardEvent<HTMLElement>,
    returnFocus: boolean,
  ): boolean => {
    if (event.key !== "Escape" || !isOpen) {
      return false;
    }
    event.stopPropagation();
    close(returnFocus);

    return true;
  };

  const handleChevronKeyDown = (event: ReactKeyboardEvent<HTMLButtonElement>) => {
    if (handleEscape(event, true)) {
      return;
    }

    if (event.key === "ArrowDown") {
      event.preventDefault();
      openAt("first");
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      openAt("last");
    }
  };

  const handleLabelKeyDown = (event: ReactKeyboardEvent<HTMLAnchorElement>) => {
    if (handleEscape(event, false)) {
      return;
    }

    if (event.key === "ArrowDown") {
      event.preventDefault();
      openAt("first");
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      openAt("last");
    }
  };

  const handlePanelKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (handleEscape(event, true)) {
      return;
    }

    const links = menuLinks();
    const index = links.indexOf(document.activeElement as HTMLAnchorElement);

    switch (event.key) {
      case "ArrowDown":
        event.preventDefault();
        focusAt(index + 1);
        break;
      case "ArrowUp":
        event.preventDefault();
        focusAt(index - 1);
        break;
      case "Home":
        event.preventDefault();
        focusAt(0);
        break;
      case "End":
        event.preventDefault();
        focusAt(links.length - 1);
        break;
      default:
        break;
    }
  };

  const handleFocusOut = (event: ReactFocusEvent<HTMLDivElement>) => {
    const next = event.relatedTarget;
    if (isOpen && next instanceof Node && !event.currentTarget.contains(next)) {
      onOpenChange(null);
    }
  };

  return (
    // eslint-disable-next-line jsx-a11y/no-static-element-interactions -- Focus leaving the link, toggle and panel closes the submenu; the controls inside are native.
    <div className="relative flex items-center" onBlur={handleFocusOut}>
      <SmartLink
        href={item.href}
        scroll={false}
        data-active={item.active}
        className={className}
        aria-current={item.active ? "page" : undefined}
        onKeyDown={handleLabelKeyDown}
      >
        <Icon icon={navIcon} size={CHROME_ICON_SIZE} className="theme-header-nav-icon shrink-0" />
        <span>{t(item.label)}</span>
      </SmartLink>

      <button
        ref={chevronRef}
        type="button"
        data-active={item.active}
        className={DESKTOP_DISCLOSURE_CLASS}
        aria-expanded={isOpen}
        aria-controls={panelId}
        aria-label={t("Show {{label}} submenu", { label: t(item.label) })}
        onClick={() => (isOpen ? close(false) : onOpenChange(item.id))}
        onKeyDown={handleChevronKeyDown}
      >
        <Icon
          icon={icons.chevronDown}
          size={14}
          className={`theme-header-nav-icon shrink-0 ${CHEVRON_TRANSITION_CLASS} ${
            isOpen ? "rotate-180" : ""
          }`}
        />
      </button>

      {/* Closed panels stay in the DOM, hidden, so their links remain discoverable without script. */}
      {/* eslint-disable-next-line jsx-a11y/no-static-element-interactions -- Arrow keys move between the panel's native links. */}
      <div
        ref={panelRef}
        id={panelId}
        hidden={!isOpen}
        onKeyDown={handlePanelKeyDown}
        className={`${NAV_PANEL_CLASS} z-50 flex w-56 flex-col gap-0.5 ${
          align === "right" ? "end-0 origin-top-right" : "start-0 origin-top-left"
        }`}
      >
        {submenu.map((child) => (
          <NavChildLink
            key={child.id}
            child={child}
            className={DESKTOP_SUBMENU_LINK_CLASS}
            onSelect={() => onOpenChange(null)}
          />
        ))}
      </div>
    </div>
  );
}

const MOBILE_SUBMENU_LINK_CLASS =
  "theme-header-nav-link theme-focus-ring theme-mobile-nav-link flex min-h-10 items-center gap-2 rounded-control border border-transparent px-3 py-2 text-sm font-medium";

const MOBILE_NAV_LINK_CLASS =
  "theme-header-nav-link theme-focus-ring theme-mobile-nav-link flex min-h-11 items-center gap-2.5 rounded-control border border-transparent px-3 py-2 text-sm font-medium";

const MOBILE_DISCLOSURE_CLASS =
  "theme-header-nav-link theme-focus-ring theme-mobile-nav-link flex h-11 w-11 shrink-0 items-center justify-center rounded-control border border-transparent";

function MobileNavItem({
  item,
  className,
  iconSize,
  isExpanded,
  onToggle,
  onNavigate,
  showActiveIndicator = false,
}: {
  item: RouteChromeNavItem;
  className: string;
  iconSize: number;
  isExpanded: boolean;
  onToggle: (id: string) => void;
  onNavigate: () => void;
  showActiveIndicator?: boolean;
}) {
  const t = useT();
  const navIcon = resolveRouteChromeIcon(item.icon);
  const label = t(item.mobileLabel ?? item.label);
  const submenu = item.submenu;

  if (!submenu) {
    return (
      <SmartLink
        href={item.href}
        scroll={false}
        onClick={onNavigate}
        data-active={item.active}
        className={className}
        aria-current={item.active ? "page" : undefined}
      >
        <Icon icon={navIcon} size={iconSize} className="theme-header-nav-icon shrink-0" />
        <span>{label}</span>
        {showActiveIndicator && item.active && (
          <div className="theme-header-nav-indicator ms-auto h-1.5 w-1.5 rounded-full" />
        )}
      </SmartLink>
    );
  }

  const submenuId = `mobile-nav-${item.id}-submenu`;

  return (
    <div>
      <div className="flex items-center">
        <SmartLink
          href={item.href}
          scroll={false}
          onClick={onNavigate}
          data-active={item.active}
          className={`${className} min-w-0 flex-1`}
          aria-current={item.active ? "page" : undefined}
        >
          <Icon icon={navIcon} size={iconSize} className="theme-header-nav-icon shrink-0" />
          <span>{label}</span>
          {showActiveIndicator && item.active && (
            <div className="theme-header-nav-indicator ms-auto h-1.5 w-1.5 rounded-full" />
          )}
        </SmartLink>

        <button
          type="button"
          data-active={item.active}
          className={MOBILE_DISCLOSURE_CLASS}
          aria-expanded={isExpanded}
          aria-controls={isExpanded ? submenuId : undefined}
          aria-label={t("Show {{label}} submenu", { label })}
          onClick={() => onToggle(item.id)}
        >
          <Icon
            icon={icons.chevronDown}
            size={16}
            className={`theme-header-nav-icon shrink-0 ${CHEVRON_TRANSITION_CLASS} ${
              isExpanded ? "rotate-180" : ""
            }`}
          />
        </button>
      </div>

      {isExpanded && (
        <div
          id={submenuId}
          className="ms-5 mt-0.5 mb-1 flex flex-col gap-0.5 border-s border-dose-divider ps-2"
        >
          {submenu.map((child) => (
            <NavChildLink
              key={child.id}
              child={child}
              className={MOBILE_SUBMENU_LINK_CLASS}
              onSelect={onNavigate}
            />
          ))}
        </div>
      )}
    </div>
  );
}

const BRAND_LIFT_CLASS =
  "transition-transform duration-base ease-out group-hover/brand:scale-[1.03] group-focus-visible/brand:scale-[1.03] motion-reduce:transition-none";

// The search row wraps on narrow screens and at larger text sizes, so sticky
// strips below the header follow its rendered height, not a fixed estimate.
const HEADER_HEIGHT_PROPERTIES = ["--theme-header-height", "--site-header-height"] as const;

function useRenderedHeaderHeight(headerRef: { current: HTMLElement | null }) {
  useEffect(() => {
    const header = headerRef.current;
    if (!header || typeof ResizeObserver === "undefined") return;
    // The body redeclares the fallback, so it needs the measured value too.
    const roots = [document.documentElement, document.body];
    let lastHeight = "";
    const sync = () => {
      const height = `${header.getBoundingClientRect().height}px`;
      if (height === lastHeight) return;
      lastHeight = height;
      for (const root of roots) {
        for (const property of HEADER_HEIGHT_PROPERTIES) root.style.setProperty(property, height);
      }
    };
    sync();
    const observer = new ResizeObserver(sync);
    observer.observe(header);
    return () => {
      observer.disconnect();
      for (const root of roots) {
        for (const property of HEADER_HEIGHT_PROPERTIES) root.style.removeProperty(property);
      }
    };
  }, [headerRef]);
}

const MENU_GLYPH_TRANSITION_CLASS =
  "transition-opacity duration-fast ease-out motion-reduce:transition-none";

interface HeaderProps {
  model: RouteChromeModel;
  onNavigate: (view: AppView) => void;
  onReplaceNavigate?: (view: AppView) => void;
  onLiveNavigate?: (view: AppView) => void;
  liveSearchClearView?: AppView | null;
  forceMobileNav?: boolean;
}

export function Header({
  model,
  onNavigate,
  onReplaceNavigate,
  onLiveNavigate,
  liveSearchClearView = null,
  forceMobileNav = false,
}: HeaderProps) {
  const t = useT();
  const aboutItem = model.secondaryNavItems.find((item) => item.id === "about");
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [expandedMobileIds, setExpandedMobileIds] = useState<readonly string[]>([]);
  const menuButtonRef = useRef<HTMLButtonElement | null>(null);
  const menuPanelRef = useRef<HTMLDivElement | null>(null);
  const handleMobileMenuBlur = (event: ReactFocusEvent<HTMLElement>) => {
    const next = event.relatedTarget;
    if (
      next instanceof Node &&
      !menuPanelRef.current?.contains(next) &&
      !menuButtonRef.current?.contains(next)
    ) {
      setIsMenuOpen(false);
    }
  };
  const desktopNavRef = useRef<HTMLDivElement | null>(null);
  const headerRef = useRef<HTMLElement | null>(null);
  useRenderedHeaderHeight(headerRef);

  const toggleMobileGroup = (id: string) => {
    setExpandedMobileIds((prev) =>
      prev.includes(id) ? prev.filter((value) => value !== id) : [...prev, id],
    );
  };

  useEffect(() => {
    setIsMenuOpen(false);
    setOpenMenuId(null);
  }, [model.currentView]);

  useEffect(() => {
    if (!isMenuOpen) {
      setExpandedMobileIds([]);
    }
  }, [isMenuOpen]);

  useEffect(() => {
    if (openMenuId === null) {
      return;
    }

    const handleClickOutside = (event: MouseEvent) => {
      if (!desktopNavRef.current?.contains(event.target as Node)) {
        setOpenMenuId(null);
      }
    };

    document.addEventListener("mousedown", handleClickOutside);

    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, [openMenuId]);

  useEffect(() => {
    if (!isMenuOpen) {
      return;
    }

    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target as Node;
      if (
        menuPanelRef.current &&
        !menuPanelRef.current.contains(target) &&
        !menuButtonRef.current?.contains(target)
      ) {
        setIsMenuOpen(false);
      }
    };

    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        const focusWasInMenu = menuPanelRef.current?.contains(document.activeElement) ?? false;
        setIsMenuOpen(false);
        if (focusWasInMenu) {
          menuButtonRef.current?.focus();
        }
      }
    };

    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleEscape);

    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleEscape);
    };
  }, [isMenuOpen]);

  return (
    <header ref={headerRef} className="app-header theme-chrome-dark theme-header-surface @container/header w-full backdrop-blur-[var(--frost-blur)] backdrop-safe">
      <div
        data-nosnippet
        className={
          forceMobileNav
            ? "flex w-full items-center gap-3 px-4 py-3 min-[1600px]:px-6 gap-fallback-row-4"
            : "flex w-full items-center gap-3 px-4 py-3 min-[1600px]:px-6 gap-fallback-row-4 lg:grid lg:grid-cols-[auto_minmax(0,1fr)_auto] lg:gap-4"
        }
      >
        <Button
          asChild
          variant="ghost"
          className="group/brand flex h-11 w-auto items-center gap-2 p-0 text-left hover:bg-transparent xl:h-10 xl:pl-0"
        >
          <SmartLink
            href={model.headerLogo.href}
            scroll={false}
            aria-label={t("{{siteName}} home", { siteName: SITE_FLAVOR_CONFIG.name })}
          >
          <span className={`relative inline-flex items-center justify-center ${BRAND_LIFT_CLASS}`}>
            <DoseWikiLogo
              width={40}
              height={40}
              className="safari-svg-gpu h-10 w-10"
              draggable={false}
            />
            {/* The server renders a missing page as home, so hide the badge rather than leave it out. */}
            <span className={model.currentView.type === "home" ? "hidden" : "contents"}>
              <SiteVersionBadge variant="logoOverlay" />
            </span>
          </span>
          <span className="hidden flex-col items-start justify-center gap-0.5 xl:flex">
            <span dir="ltr" className={`theme-text-primary inline-flex items-center text-2xl font-display font-bold leading-none tracking-tight ${BRAND_LIFT_CLASS}`}>
              <SiteWordmark />
            </span>
            <SiteVersionBadge variant="header" />
          </span>
          </SmartLink>
        </Button>

        <div
          className={
            forceMobileNav
              ? "flex min-h-11 min-w-0 flex-1 items-center"
              : "flex min-h-11 min-w-0 flex-1 items-center lg:w-full lg:max-w-none"
          }
        >
          <GlobalSearch
            currentView={model.currentView}
            onNavigate={onNavigate}
            onReplaceNavigate={onReplaceNavigate}
            onLiveNavigate={onLiveNavigate}
            containerClassName="min-w-0 w-full"
            compact
            liveResultsMode
            liveSearchClearView={liveSearchClearView}
          />
        </div>

        <div
          ref={desktopNavRef}
          className={forceMobileNav ? "hidden" : "ms-auto hidden flex-shrink-0 items-center gap-2 lg:ms-0 lg:flex"}
        >
          <nav aria-label={t("Main navigation")} className="flex items-center gap-2">
            <div className="flex items-center gap-0.5">
              {model.primaryNavItems.map((item) => (
                <DesktopNavItem
                  key={item.id}
                  item={item}
                  align="left"
                  isOpen={openMenuId === item.id}
                  onOpenChange={setOpenMenuId}
                  className={DESKTOP_NAV_LINK_CLASS}
                />
              ))}
            </div>

            {aboutItem && (
              <DesktopNavItem
                item={aboutItem}
                align="right"
                isOpen={openMenuId === aboutItem.id}
                onOpenChange={setOpenMenuId}
                className={DESKTOP_NAV_LINK_CLASS}
              />
            )}
          </nav>

          <div className="theme-divider mx-2 h-6 w-px" />

          <AppearanceControls iconSize={CHROME_ICON_SIZE} sideOffset={12} />
        </div>

        <div className={forceMobileNav ? "ms-auto flex flex-shrink-0 items-center gap-2" : "ms-auto flex flex-shrink-0 items-center gap-2 lg:hidden"}>
          <AppearanceControls iconSize={CHROME_ICON_SIZE} alignOffset={-52} sideOffset={15} />
          <div className="relative">
            <Button
              ref={menuButtonRef}
              variant="ghost" shape="pill"
              size="icon"
              onClick={() => setIsMenuOpen((prev) => !prev)}
              onBlur={isMenuOpen ? handleMobileMenuBlur : undefined}
              data-open={isMenuOpen}
              className="theme-header-icon-button h-11 w-11 rounded-card [&_svg]:size-5"
              aria-expanded={isMenuOpen}
              aria-controls={isMenuOpen ? "mobile-nav" : undefined}
            >
              <span aria-hidden="true" className="relative h-5 w-5">
                <Icon
                  icon="lucide:menu"
                  size={CHROME_ICON_SIZE}
                  className={`absolute inset-0 ${MENU_GLYPH_TRANSITION_CLASS} ${isMenuOpen ? "opacity-0" : "opacity-100"}`}
                />
                <Icon
                  icon="lucide:x"
                  size={CHROME_ICON_SIZE}
                  className={`absolute inset-0 ${MENU_GLYPH_TRANSITION_CLASS} ${isMenuOpen ? "opacity-100" : "opacity-0"}`}
                />
              </span>
              <span className="sr-only">{t("Toggle navigation")}</span>
            </Button>

          {isMenuOpen && (
            // eslint-disable-next-line jsx-a11y/no-static-element-interactions -- Tabbing out of the panel closes it; the controls inside are native.
            <div
              ref={menuPanelRef}
              id="mobile-nav"
              onBlur={handleMobileMenuBlur}
              className={`${NAV_PANEL_CLASS} end-0 w-64 origin-top-right`}
            >
              <nav aria-label={t("Main navigation")} className="flex flex-col">
                <div className="flex flex-col gap-0.5">
                  {model.primaryNavItems.map((item) => (
                    <MobileNavItem
                      key={item.id}
                      item={item}
                      iconSize={CHROME_ICON_SIZE}
                      showActiveIndicator
                      isExpanded={expandedMobileIds.includes(item.id)}
                      onToggle={toggleMobileGroup}
                      onNavigate={() => setIsMenuOpen(false)}
                      className={MOBILE_NAV_LINK_CLASS}
                    />
                  ))}
                </div>

                <div className="theme-gradient-divider my-2 h-px" />

                {aboutItem && (
                  <MobileNavItem
                    item={aboutItem}
                    iconSize={CHROME_ICON_SIZE}
                    isExpanded={expandedMobileIds.includes(aboutItem.id)}
                    onToggle={toggleMobileGroup}
                    onNavigate={() => setIsMenuOpen(false)}
                    className={MOBILE_NAV_LINK_CLASS}
                  />
                )}
              </nav>
            </div>
          )}
          </div>

        </div>
      </div>
    </header>
  );
}
