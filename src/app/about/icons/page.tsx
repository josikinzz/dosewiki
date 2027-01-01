import { buildPublicPageMetadata } from "@server/next/publicSite";
import { PageHeader } from "@/components/layout/PageHeader";
import { PublicContentShell } from "@/components/layout/PublicPagePrimitives";
import { IconLibrary } from "@/features/icon-library/IconLibrary";
import { buildIconLibraryData } from "@/features/icon-library/iconLibraryData";

export function generateMetadata() {
  return buildPublicPageMetadata({
    title: "Icon library",
    description: "Every dose.wiki icon in one place: substances, drug classes, receptors, routes and interface symbols, free to download as SVG.",
    pathname: "/about/icons",
  });
}

export default function IconLibraryPage() {
  const data = buildIconLibraryData();
  return (
    <PublicContentShell width="wide">
      <PageHeader
        title="Icon library"
        icon="lucide:shapes"
        description={`The ${data.drawings.length.toLocaleString("en")} icons drawn for dose.wiki, from Josie Icons ${data.version}. Free to use under the MIT license.`}
      />
      <IconLibrary data={data} />
    </PublicContentShell>
  );
}
