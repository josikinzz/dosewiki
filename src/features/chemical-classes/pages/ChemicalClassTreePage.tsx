"use client";

import { useEffect, useMemo } from "react";
import { SmartLink } from "@/components/common/SmartLink";
import { useRouter } from "next/navigation";
import { useT, useUiLocale } from "@/i18n/client";
import { readerHref } from "@/utils/readerNavigation";

import { Icon } from "@/components/common/Icon";
import { PageHeader } from "@/components/layout/PageHeader";
import { PublicContentShell } from "@/components/layout/PublicPagePrimitives";
import { StateCard } from "@/components/common/StateCard";
import { getChemicalClassIcon } from "@/data/config/categoryIcons";
import { icons } from "@/utils/iconNames";
import { cn } from "@/lib/utils";
import { ChemicalClassLabel } from "../components/ChemicalClassLabel";
import type { ChemicalClassTreeNode, ChemicalClassTreePayload } from "../types";

const CHEMICAL_CLASS_INDEX_ICON = icons.hexagon;

interface ChemicalClassTreePageProps {
  payload: ChemicalClassTreePayload;
}

function TreeLink({
  node,
  isRoot = false,
  crossReference = false,
}: {
  node: ChemicalClassTreeNode;
  isRoot?: boolean;
  crossReference?: boolean;
}) {
  const t = useT();

  return (
    <div className="flex min-h-8 items-center">
      <SmartLink
        href={`/chemical-classes/${node.key}`}
        className={cn(
          "theme-focus-ring inline-flex min-w-0 items-start gap-2 rounded-chip leading-6 transition-colors underline-offset-4 hover:underline",
          isRoot ? "text-base font-semibold sm:text-lg" : "text-sm sm:text-base",
          crossReference ? "theme-class-tree-reference theme-text-faint" : "theme-accent-heading",
        )}
      >
        <Icon
          icon={getChemicalClassIcon(node.key) ?? icons.hexagon}
          size={20}
          className="mt-0.5 shrink-0"
        />
        <ChemicalClassLabel label={t(node.label)} count={node.rolledTotal} crossReference={crossReference} />
      </SmartLink>
    </div>
  );
}

function TreeNode({
  nodeKey,
  payload,
  depth,
  renderedAsPrimary,
}: {
  nodeKey: string;
  payload: ChemicalClassTreePayload;
  depth: number;
  renderedAsPrimary: Set<string>;
}) {
  const node = payload.nodes[nodeKey];
  if (!node) return null;

  const primaryParent = node.parents[0];
  const isPrimaryPlacement = depth === 0 || !primaryParent || renderedAsPrimary.has(primaryParent);
  const nextRenderedAsPrimary = new Set(renderedAsPrimary);
  if (isPrimaryPlacement) nextRenderedAsPrimary.add(node.key);

  return (
    <li>
      <TreeLink node={node} isRoot={depth === 0} crossReference={!isPrimaryPlacement} />
      {isPrimaryPlacement && node.children.length > 0 ? (
        <ul className="border-dose-divider ms-2.5 mt-1 space-y-1 border-s ps-1 sm:ps-3.5">
          {node.children.map((childKey) => (
            <TreeNode
              key={childKey}
              nodeKey={childKey}
              payload={payload}
              depth={depth + 1}
              renderedAsPrimary={nextRenderedAsPrimary}
            />
          ))}
        </ul>
      ) : null}
    </li>
  );
}

export function ChemicalClassTreePage({ payload }: ChemicalClassTreePageProps) {
  const router = useRouter();
  const locale = useUiLocale();
  const t = useT();

  useEffect(() => {
    const key = window.location.hash.slice(1);
    if (key && payload.nodes[key]) {
      router.replace(readerHref(`/chemical-classes/${key}`, locale));
    }
  }, [locale, payload.nodes, router]);

  const { branchingRoots, leafRoots } = useMemo(() => {
    const sorted = [...payload.roots].sort(
      (a, b) => (payload.nodes[b]?.rolledTotal ?? 0) - (payload.nodes[a]?.rolledTotal ?? 0),
    );
    return {
      branchingRoots: sorted.filter((key) => (payload.nodes[key]?.children.length ?? 0) > 0),
      leafRoots: sorted.filter((key) => (payload.nodes[key]?.children.length ?? 0) === 0),
    };
  }, [payload]);

  return (
    <PublicContentShell width="wide" focusTarget className="max-w-none 2xl:px-8">
      <div className="mx-auto max-w-3xl md:max-w-4xl">
        <PageHeader
          className="sm:mb-8"
          title={t("Chemical Class Index")}
          mobileTitleLayout="wrap"
          icon={CHEMICAL_CLASS_INDEX_ICON}
        />
        <div className="relative z-10 -mt-12 mb-12 flex flex-col items-center gap-2 sm:-mt-4">
          <a
            href="https://anodyne.wiki/"
            target="_blank"
            rel="noopener noreferrer"
            className="group inline-flex items-center gap-2 py-1 transition-colors"
          >
            <span className="theme-text-faint text-xs transition group-hover:text-dose-text-secondary">
              {t("Class taxonomy adapted from")}{" "}
              <span className="theme-text-secondary font-semibold underline decoration-dose-divider decoration-1 underline-offset-[3px] transition group-hover:text-dose-accent group-hover:decoration-dose-accent">
                0xea / AnodyneWiki
              </span>
            </span>
          </a>
        </div>
      </div>

      {payload.roots.length === 0 ? (
        <StateCard
          badge={t("No classes")}
          badgeVariant="secondary"
          title={t("No chemical classes found")}
          description={t("No curated chemical classes have been published yet.")}
          icon="lucide:hexagon"
          tone="neutral"
        />
      ) : (
        <nav aria-label={t("Chemical class tree")} className="mx-auto mt-8 max-w-2xl sm:mt-10">
          <p className="theme-text-secondary mb-8 text-sm leading-6 sm:mb-10">
            {t(
              "Classes are arranged by structure, from broad scaffolds to specific families. A dimmed entry with an arrow appears in more than one branch; follow it to see its subclasses.",
            )}
          </p>

          <div className="space-y-10">
            {branchingRoots.map((rootKey) => (
              <ul key={rootKey} className="space-y-1">
                <TreeNode
                  nodeKey={rootKey}
                  payload={payload}
                  depth={0}
                  renderedAsPrimary={new Set()}
                />
              </ul>
            ))}
          </div>

          {leafRoots.length > 0 ? (
            <ul className="mt-10 space-y-1">
              {leafRoots.map((rootKey) => {
                const node = payload.nodes[rootKey];
                if (!node) return null;
                return (
                  <li key={rootKey}>
                    <TreeLink node={node} isRoot />
                  </li>
                );
              })}
            </ul>
          ) : null}
        </nav>
      )}
    </PublicContentShell>
  );
}
