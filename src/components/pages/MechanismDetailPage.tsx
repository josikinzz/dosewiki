import { PublicChipNav } from "@/components/common/PublicTokens";
import { PageHeader } from "@/components/layout/PageHeader";
import {
  PublicContentShell,
  PublicSectionHeading,
} from "@/components/layout/PublicPagePrimitives";
import { CategoryGrid } from "@/features/article/components/sections/CategoryGrid";
import { mechanismActivityIcon } from "@/features/article/components/sections/pharmacologyMechanisms";
import { SmartLink } from "@/components/common/SmartLink";
import { Surface } from "@/components/ui/surface";
import { publicHref } from "@/utils/publicHref";
import type { DosageCategoryGroup, MechanismDetail } from "../../data/builders/library";
import { qualifiedMechanismName } from "@/data/config/publishedMechanisms";
import { getMechanismSectionId } from "./mechanismSectionId";

interface MechanismDetailPageProps {
  detail: MechanismDetail;
  drugHrefPrefix?: string;
  categoryHrefPrefix?: string;
  activeQualifierSlug?: string;
}

export function MechanismDetailPage({
  detail,
  drugHrefPrefix,
  categoryHrefPrefix,
  activeQualifierSlug,
}: MechanismDetailPageProps) {
  const { definition, qualifiers, defaultQualifierKey } = detail;
  const targetQualifierKey = activeQualifierSlug ?? defaultQualifierKey;
  const qualifierNav = qualifiers.length > 1;
  const orderedQualifiers = activeQualifierSlug
    ? qualifiers.filter((qualifier) => qualifier.key === targetQualifierKey)
    : qualifiers;
  const activeQualifier = activeQualifierSlug
    ? qualifiers.find((qualifier) => qualifier.key === activeQualifierSlug)
    : undefined;
  const pageName = activeQualifier
    ? qualifiedMechanismName(definition.name, activeQualifier.key)
    : definition.name;
  const substances = `substance${definition.total === 1 ? "" : "s"}`;
  const actionIcon = mechanismActivityIcon(definition.name);

  return (
    <PublicContentShell width="wide" focusTarget>
      <PageHeader
        title={pageName}
        mobileTitleLayout="wrap"
        titleClassName="max-w-full wrap-anywhere!"
        icon={actionIcon ?? "section:pharmacology"}
        description={activeQualifier && activeQualifier.total < definition.total
          ? `${activeQualifier.total} of ${definition.total} ${substances} with this mechanism.`
          : `${definition.total} ${substances} with this mechanism.`}
      />

      {qualifierNav ? (
        <PublicChipNav
          ariaLabel="Mechanism qualifiers"
          className="mt-6"
          items={qualifiers.map((qualifier) => ({
            id: qualifier.key,
            label: qualifier.label,
            count: qualifier.total,
            href: publicHref.mechanism(
              definition.slug,
              qualifier.key === defaultQualifierKey ? undefined : qualifier.key,
            ),
            active: qualifier.key === targetQualifierKey,
          }))}
        />
      ) : null}

      <div className="mt-10 space-y-12">
        {orderedQualifiers.map((qualifier) => {
          const sectionId = getMechanismSectionId(definition.slug, qualifier.key);
          const qualifierIcon = mechanismActivityIcon(definition.name, qualifier.label);
          const subtitle = `${qualifier.total} substance${qualifier.total === 1 ? "" : "s"}`;
          const groups: DosageCategoryGroup[] = qualifier.groups;

          return (
            <Surface
              key={qualifier.key}
              asChild
              variant="muted"
              padding="lg"
              radius="xl"
              className="shadow-[var(--theme-elevation-panel-deep)]"
            >
              <section id={sectionId} aria-label={orderedQualifiers.length > 1 ? undefined : pageName} className="scroll-mt-28 md:scroll-mt-32">
                {orderedQualifiers.length > 1 ? (
                  <PublicSectionHeading
                    variant="card"
                    icon={qualifierIcon === actionIcon ? undefined : qualifierIcon}
                    iconLabel="Mechanism qualifier"
                    title={qualifier.label}
                    titleElement="h2"
                    actions={
                      <span className="theme-text-faint text-sm">
                        {subtitle}
                      </span>
                    }
                  />
                ) : null}

                <div className={orderedQualifiers.length > 1 ? "mt-6" : undefined}>
                  {groups.length > 0 ? (
                    <CategoryGrid
                      groups={groups}
                      idPrefix={`${sectionId}-`}
                      drugHrefPrefix={drugHrefPrefix}
                      categoryHrefPrefix={categoryHrefPrefix}
                      hideEmptyGroups
                      limitColumns
                    />
                  ) : (
                    <Surface variant="muted" padding="sm" radius="lg" asChild>
                      <p className="theme-text-secondary text-sm">
                        No substances listed here yet.
                      </p>
                    </Surface>
                  )}
                </div>
              </section>
            </Surface>
          );
        })}
      </div>

      <SmartLink
        href={publicHref.substances()}
        className="theme-text-secondary theme-focus-ring type-supporting-copy mx-auto mt-10 block w-fit underline underline-offset-4"
      >
        All substances
      </SmartLink>
    </PublicContentShell>
  );
}
