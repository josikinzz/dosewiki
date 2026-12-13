import type { IconName } from "@/components/common/Icon";
import type { RouteChromeIcon } from "@/types/navigation";

const ROUTE_CHROME_ICONS = {
  substances: "home:substances",
  effects: "home:effects",
  replications: "home:replications",
  reports: "home:reports",
  about: "home:about",
  dev: "lucide:settings",
  github: "ph:github-logo-bold",
} satisfies Record<RouteChromeIcon, IconName>;

export function resolveRouteChromeIcon(icon: RouteChromeIcon): IconName {
  return ROUTE_CHROME_ICONS[icon];
}
