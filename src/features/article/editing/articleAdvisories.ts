import {
  articleDoseWarnings, DOSE_TIERS, DURATION_STAGES, type DoseTier, type DurationStageKey,
} from "@/features/dev/forms/doseRouteChecks";
import {
  INTERACTION_TIER_LABELS, interactionName, interactionOverlaps, type InteractionTier,
} from "@/features/dev/forms/interactionChecks";
import type { SubstanceArticle } from "@/schema";

export type AdvisoryTarget =
  | { section: "dosage"; route: string; field: DoseTier | DurationStageKey }
  | { section: "interactions"; tier: InteractionTier; index: number };

type Advisory = { message: string; action: string; target: AdvisoryTarget };

const routeKey = (name: string) => (name ?? "").trim().toLowerCase();

// The shared checks return text only. Keep their rules and wording intact and
// find the participating fields by omitting one value at a time.
function affectedField<Key extends string>(
  fields: readonly (readonly [Key, string])[],
  changed: (key: Key) => boolean,
  resolves: (key: Key) => boolean,
) {
  const involved = fields.filter(([key]) => resolves(key));
  return involved.find(([key]) => changed(key)) ?? involved[0] ?? fields.find(([key]) => changed(key)) ?? fields[0];
}

export function articleAdvisories(article: SubstanceArticle, live: SubstanceArticle, interactionsChanged: boolean): Advisory[] {
  const warnings: Advisory[] = [];
  for (const route of article.dosage?.routes ?? []) {
    const before = live.dosage?.routes?.find((entry) => routeKey(entry.route) === routeKey(route.route));
    const ranges = route.dose_ranges;
    const checks = (omit?: DoseTier) => articleDoseWarnings({
      dosage: { routes: [{ ...route, dose_ranges: omit ? { ...ranges, [omit]: null } : ranges }] },
    }, live);
    for (const message of checks()) {
      const [field, label] = affectedField(DOSE_TIERS,
        (key) => JSON.stringify(ranges?.[key]) !== JSON.stringify(before?.dose_ranges?.[key]),
        (key) => !checks(key).includes(message));
      warnings.push({ message, action: `Edit ${route.route} ${label.toLowerCase()}`, target: { section: "dosage", route: route.route, field } });
    }
  }
  for (const route of article.duration?.routes ?? []) {
    const before = live.duration?.routes?.find((entry) => routeKey(entry.route) === routeKey(route.route));
    const stages = route.stages;
    const checks = (omit?: DurationStageKey) => articleDoseWarnings({
      duration: { routes: [{ ...route, stages: omit ? { ...stages, [omit]: null } : stages }] },
    }, live);
    for (const message of checks()) {
      const [field, label] = affectedField(DURATION_STAGES,
        (key) => JSON.stringify(stages?.[key]) !== JSON.stringify(before?.stages?.[key]),
        (key) => !checks(key).includes(message));
      warnings.push({ message, action: `Edit ${route.route} ${label.toLowerCase()}`, target: { section: "dosage", route: route.route, field } });
    }
  }
  if (interactionsChanged) {
    for (const { label, name, tiers } of interactionOverlaps(article.interactions)) {
      const matches = (value: string) => interactionName(value).toLowerCase() === name;
      const tier = tiers.find((key) => !live.interactions?.[key]?.some(matches)) ?? tiers[0];
      const index = article.interactions[tier].findIndex(matches);
      warnings.push({
        message: `Interactions: ${label} is listed under ${tiers.map((key) => INTERACTION_TIER_LABELS[key]).join(" and ")}.`,
        action: `Find ${label} under ${INTERACTION_TIER_LABELS[tier]}`,
        target: { section: "interactions", tier, index },
      });
    }
  }
  return warnings;
}
