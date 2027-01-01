import { getPublicCoverageSubstances } from "@server/data/publicData";
import { buildPublicPageMetadata } from "@server/next/publicSite";
import { flavoredCopyKey, flavoredCopyText, getCopyByKeys } from "@server/next/copyBlocks";
import { PageHeader } from "@/components/layout/PageHeader";
import { PublicContentShell } from "@/components/layout/PublicPagePrimitives";
import { Surface } from "@/components/ui/surface";
import { CoverageLegend } from "@/features/coverage/CoverageLegend";
import { CoverageTable } from "@/features/coverage/CoverageTable";
import { getCoverageColumns } from "@/features/coverage/coverageModel";
import { SITE_FLAVOR_CONFIG } from "@/config/siteFlavor";

export const revalidate = 86400;

export async function generateMetadata() {
  const copy = await getCopyByKeys([flavoredCopyKey("seo-about-coverage-description")]);

  return buildPublicPageMetadata({
    title: "Coverage",
    description: flavoredCopyText(
      copy,
      "seo-about-coverage-description",
      `Per-section content and citation coverage across every ${SITE_FLAVOR_CONFIG.name} substance article.`,
    ),
    pathname: "/about/coverage",
    noIndex: true,
  });
}

export default async function CoveragePage() {
  const rows = (await getPublicCoverageSubstances())
    .filter((row) => Boolean(row.slug))
    .sort((left, right) => left.name.localeCompare(right.name));
  const columns = getCoverageColumns();

  return (
    <PublicContentShell width="wide">
      <PageHeader
        title="Coverage"
        icon="ph:grid-four"
        description="Which article sections are written, and which carry citations."
      />

      <div className="space-y-8">
        <CoverageTable columns={columns} rows={rows} />

        <Surface variant="subtle" padding="lg" radius="xl">
          <CoverageLegend />
          <p className="theme-text-faint mt-6 border-t border-dose-divider pt-4 text-xs">
            An empty section has no published text. Reviewed means an editor has
            finished a manual review.
          </p>
        </Surface>
      </div>
    </PublicContentShell>
  );
}
