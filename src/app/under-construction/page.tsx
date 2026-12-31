import { buildPublicPageMetadata } from "@server/next/publicSite";
import type { Metadata } from "next";
import { ConstructionLanding } from "../_components/ConstructionLanding";
import { SITE_FLAVOR_CONFIG } from "@/config/siteFlavor";

export const metadata: Metadata = {
  ...buildPublicPageMetadata({
    pathname: "/under-construction",
    title: SITE_FLAVOR_CONFIG.name,
    description: `Archived construction-state preview for ${SITE_FLAVOR_CONFIG.name}.`,
  }),
  title: `${SITE_FLAVOR_CONFIG.name}: construction preview`,
  description: `Archived construction-state preview for ${SITE_FLAVOR_CONFIG.name}.`,
  robots: {
    index: false,
    follow: false,
  },
};

export default function UnderConstructionPage() {
  return <ConstructionLanding />;
}
