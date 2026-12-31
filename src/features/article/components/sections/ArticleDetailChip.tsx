import { useId, useLayoutEffect, useRef, type MouseEvent, type ReactNode } from "react";
import { ExpandButton } from "@/components/common/ExpandButton";
import { Icon, type IconName } from "@/components/common/Icon";
import { PublicNameChip } from "@/components/common/PublicTokens";
import { SmartLink } from "@/components/common/SmartLink";
import { cn } from "@/lib/utils";
import { isPlainLeftClick } from "@/utils/navigation";

interface ArticleDetailChipProps {
  name: string;
  href: string | null;
  onNavigate?: () => void;
  expanded: boolean;
  expandedIcon?: IconName;
  onToggle: () => void;
  toggleLabel: string;
  children?: ReactNode;
  /** Keep citation markers addressable inside a collapsed panel. */
  keepMounted?: boolean;
}

export function ArticleDetailChip({
  name,
  href,
  onNavigate,
  expanded,
  expandedIcon,
  onToggle,
  toggleLabel,
  children,
  keepMounted = false,
}: ArticleDetailChipProps) {
  const panelId = useId();
  const position = useRef<{ button: HTMLButtonElement; top: number } | null>(null);

  function toggle() {
    const button = document.getElementById(panelId)?.parentElement?.querySelector("button");
    if (button) {
      position.current = { button, top: button.getBoundingClientRect().top };
      button.focus({ preventScroll: true });
    }
    onToggle();
  }

  // Replacing a long open description can pull the next control behind the
  // sticky header. Preserve its old position only if it would leave view.
  useLayoutEffect(() => {
    const before = position.current;
    position.current = null;
    if (!before || before.top < 0 || before.top >= window.innerHeight) return;
    const { button } = before;
    const bounds = button.getBoundingClientRect();
    const section = button.closest("section[id]") ?? button;
    const inset = Number.parseFloat(getComputedStyle(section).scrollMarginTop) || 0;
    if (bounds.top < inset || bounds.bottom > window.innerHeight) {
      const top = Math.max(inset, Math.min(before.top, window.innerHeight - bounds.height));
      window.scrollBy({ top: bounds.top - top, behavior: "instant" });
    }
  }, [expanded]);

  const handleLinkClick = onNavigate
    ? (event: MouseEvent<HTMLAnchorElement>) => {
        if (!isPlainLeftClick(event)) return;
        event.preventDefault();
        onNavigate();
      }
    : undefined;

  if (!children) {
    return href ? (
      <PublicNameChip
        as={SmartLink}
        href={href}
        onClick={handleLinkClick}
        className="theme-article-detail-chip"
        interactive
      >
        {name}
      </PublicNameChip>
    ) : (
      <PublicNameChip>{name}</PublicNameChip>
    );
  }

  const title = (
    <>
      {expanded && expandedIcon && (
        <Icon icon={expandedIcon} size={16} className="theme-icon-accent shrink-0" />
      )}
      {name}
    </>
  );

  // The same label and disclosure stay mounted as the chip grows into a row.
  return (
    <PublicNameChip
      as="div"
      className={cn("theme-article-detail-chip", href && "theme-article-split-chip")}
      data-expanded={expanded}
    >
      {href && (
        <SmartLink
          href={href}
          onClick={handleLinkClick}
          className="theme-focus-ring min-w-0 rounded-chip"
        >
          {title}
        </SmartLink>
      )}
      <ExpandButton
        variant="inline"
        isExpanded={expanded}
        onToggle={toggle}
        ariaLabel={toggleLabel}
        ariaControls={panelId}
      >
        {!href && title}
      </ExpandButton>
      <div
        id={panelId}
        hidden={!expanded}
        className="theme-article-detail-panel theme-reveal-enter min-w-0 text-start font-normal"
      >
        {(expanded || keepMounted) && children}
      </div>
    </PublicNameChip>
  );
}
