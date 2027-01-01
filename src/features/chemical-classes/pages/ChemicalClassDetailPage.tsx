import { SmartLink } from "@/components/common/SmartLink";
import { t } from "@/i18n/server";

import { Button } from "@/components/ui/button";
import { Icon } from "@/components/common/Icon";
import { StateCard } from "@/components/common/StateCard";
import { PageHeader } from "@/components/layout/PageHeader";
import { PublicContentShell } from "@/components/layout/PublicPagePrimitives";
import { CategoryIntro } from "@/components/pages/CategoryIntro";
import { icons } from "@/utils/iconNames";
import { cn } from "@/lib/utils";
import { MoleculeImage } from "@/components/pages/MoleculeImage";
import { ChemicalClassLabel, ChemicalClassName } from "../components/ChemicalClassLabel";
import { StructurePanels } from "../components/StructurePanels";
import type { ChemicalClassDetail, ChemicalClassTreeSummary } from "../types";

interface ChemicalClassDetailPageProps {
  detail: ChemicalClassDetail;
}

const INDENT_PX = 22;

function LineageRow({
  item,
  depth,
  tone,
  followsSibling = false,
}: {
  item: ChemicalClassTreeSummary;
  depth: number;
  tone: "ancestor" | "current" | "child" | "bioisostere";
  followsSibling?: boolean;
}) {
  const content = <ChemicalClassLabel label={t(item.label)} count={item.rolledTotal} />;

  return (
    <div
      className="flex min-h-8 items-center"
      style={depth > 0 ? { paddingInlineStart: (depth - 1) * INDENT_PX } : undefined}
    >
      {depth > 0 ? (
        <span
          aria-hidden
          className={cn(
            "border-dose-divider me-2 w-3 shrink-0 self-start rounded-es-chip border-b border-s",
            // Reaches back up to the previous sibling, so the branch is one line.
            followsSibling ? "-mt-4 h-9" : "mt-1 h-4",
          )}
        />
      ) : null}
      {tone === "current" ? (
        <span className="theme-accent-heading min-w-0 text-sm font-semibold leading-6 sm:text-base">
          {content}
        </span>
      ) : (
        <SmartLink
          href={`/chemical-classes/${item.key}`}
          className={cn(
            "theme-focus-ring min-w-0 rounded-chip text-sm leading-6 transition-colors underline-offset-4 hover:underline sm:text-base",
            tone === "bioisostere" ? "theme-text-faint" : "theme-text-secondary",
          )}
        >
          {content}
        </SmartLink>
      )}
    </div>
  );
}

function LineageStack({ detail }: { detail: ChemicalClassDetail }) {
  const ancestors = detail.lineage.slice(0, -1);
  const currentDepth = Math.max(detail.lineage.length - 1, 0);
  const current: ChemicalClassTreeSummary = detail.lineage[currentDepth] ?? {
    key: detail.key,
    label: detail.label,
    rolledTotal: detail.total,
  };

  return (
    <nav
      aria-label={t("{{className}} lineage", { className: t(detail.label) })}
      className="space-y-1"
    >
      {ancestors.map((item, index) => (
        <LineageRow key={item.key} item={item} depth={index} tone="ancestor" />
      ))}

      {detail.bioisosteres.map((item, index) => (
        <LineageRow key={item.key} item={item} depth={currentDepth} tone="bioisostere" followsSibling={index > 0} />
      ))}

      <LineageRow item={current} depth={currentDepth} tone="current" followsSibling={detail.bioisosteres.length > 0} />

      {detail.children.map((child, index) => (
        <LineageRow key={child.key} item={child} depth={currentDepth + 1} tone="child" followsSibling={index > 0} />
      ))}
    </nav>
  );
}

function LineageBlock({ detail }: { detail: ChemicalClassDetail }) {
  const relatedCount = detail.lineage.length - 1 + detail.children.length + detail.bioisosteres.length;
  const hasLineage = relatedCount > 0 || detail.otherParents.length > 0;
  if (!hasLineage && !detail.structureUrl) return null;

  return (
    <section
      aria-label={t("{{className}} classification", { className: t(detail.label) })}
      className="mx-auto mt-8 max-w-4xl sm:mt-10"
    >
      <div className={cn("flex flex-col gap-6 sm:flex-row sm:items-start sm:gap-10", hasLineage ? "sm:justify-between" : "sm:justify-center")}>
        <div className={hasLineage ? "min-w-0 flex-1" : "hidden"}>
          {relatedCount > 0 ? <LineageStack detail={detail} /> : null}

          {detail.otherParents.length > 0 ? (
            <p className="theme-text-faint mt-4 text-sm leading-6 wrap-anywhere">
              {t("Also classified under:")}{" "}
              {detail.otherParents.map((parent, index) => (
                <span key={parent.key}>
                  {index > 0 ? ", " : null}
                  <SmartLink
                    href={`/chemical-classes/${parent.key}`}
                    className="theme-focus-ring rounded-chip underline-offset-4 transition-colors hover:opacity-85 hover:underline"
                  >
                    {t(parent.label)}
                  </SmartLink>
                </span>
              ))}
            </p>
          ) : null}
        </div>

        {detail.structureUrl ? (
          <figure className="shrink-0 self-center sm:self-start">
            <MoleculeImage
              src={detail.structureUrl}
              priority
              alt={t("Generic {{className}} structure with variable R-group positions", {
                className: t(detail.label),
              })}
              width={240}
              height={160}
              className="theme-molecule-image mx-auto h-32 w-auto max-w-[15rem] object-contain sm:h-36"
            />
            <figcaption className="theme-text-faint mt-2 text-center text-xs">
              {detail.key === "noble-gas" ? t("Xenon") : t("Generic structure")}
            </figcaption>
          </figure>
        ) : null}
      </div>
    </section>
  );
}

export function ChemicalClassDetailPage({ detail }: ChemicalClassDetailPageProps) {
  const panels = detail.panels;
  const title = t(detail.label);

  return (
    <PublicContentShell width="wide" focusTarget className="max-w-none 2xl:px-8">
      <div className="mx-auto max-w-3xl md:max-w-4xl">
        <Button variant="secondary" shape="pill" size="pill" asChild className="mb-6">
          <SmartLink href="/chemical-classes">
            <Icon icon={icons.arrowLeft} size={16} />
            {t("All chemical classes")}
          </SmartLink>
        </Button>

        <PageHeader
          className="sm:mb-8"
          title={<ChemicalClassName label={title} />}
          mobileTitleLayout="wrap"
          titleClassName={cn(
            "max-w-full wrap-anywhere!",
            title.length > 15 && "text-[length:min(var(--type-size-title),max(1.375rem,6.75vw))]!",
          )}
          icon={detail.icon}
        />
      </div>

      <LineageBlock detail={detail} />

      <CategoryIntro
        content={detail.description ? { definition: t(detail.description) } : undefined}
        activeTab={detail.key}
      />

      <div className="mt-8 sm:mt-12">
        {detail.total === 0 ? (
          <StateCard
            className="mx-auto w-full max-w-xl"
            title={t("No substances in this class yet.")}
            description={detail.children.length > 0 ? t("Explore its subclasses above.") : undefined}
            icon="lucide:hexagon"
            tone="neutral"
          />
        ) : (
          <StructurePanels panels={panels} molecules={detail.molecules} />
        )}
      </div>
    </PublicContentShell>
  );
}
