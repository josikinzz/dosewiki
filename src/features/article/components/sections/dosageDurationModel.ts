import type { IconName } from "@/components/common/Icon";
import type { Translate } from "@/i18n/messages";
import { ROUTE_LABELS } from "./routeLabels";

export const ROUTE_ICONS: Record<string, IconName> = {
  oral: "route:oral",
  insufflated: "route:insufflated",
  intranasal: "route:intranasal",
  snorted: "route:snorted",
  iv: "route:iv",
  intravenous: "route:intravenous",
  im: "route:im",
  intramuscular: "route:intramuscular",
  "i.m.": "route:i-m",
  "iv/im": "route:iv-im",
  injection: "route:injection",
  injected: "route:injected",
  intrathecal: "route:intrathecal",
  subcutaneous: "route:subcutaneous",
  transdermal: "route:transdermal",
  smoked: "route:smoked",
  inhaled: "route:inhaled",
  vaporized: "route:vaporized",
  vapourized: "route:vaporized",
  sublingual: "route:sublingual",
  rectal: "route:rectal",
  buccal: "route:buccal",
};

export function getRouteIcon(route: string): IconName | undefined {
  const key = route.trim().toLowerCase();
  return key.endsWith(" (oral)") ? ROUTE_ICONS.oral : ROUTE_ICONS[key];
}

function capitalizeRoute(route: string): string {
  return route.charAt(0).toUpperCase() + route.slice(1);
}

export function getRouteLabelKey(route: string): string {
  return ROUTE_LABELS[route.toLowerCase()] ?? capitalizeRoute(route);
}

export function formatRouteLabel(t: Translate, route: string): string {
  return t(getRouteLabelKey(route));
}

export function formatDose(
  range: { min: number | null; max: number | null; unit: string } | null,
  isThreshold = false,
): string {
  if (!range || (range.min === null && range.max === null)) return "N/A";
  if (range.min !== null && range.max !== null) {
    if (range.min === range.max) return `${range.min} ${range.unit}`;
    return `${range.min}-${range.max} ${range.unit}`;
  }
  if (range.min !== null)
    return isThreshold
      ? `~${range.min} ${range.unit}`
      : `${range.min}+ ${range.unit}`;
  return `${range.max} ${range.unit}`;
}
