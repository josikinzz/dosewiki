import { catalogIconSlug } from "../utils/josieIconCatalog";
import { isWarningBannerIcon } from "./substanceWarningBanners";

/** The editor and API also reject `josie:` names that have no drawing. */
export function isKnownWarningBannerIcon(name: unknown): boolean {
  return isWarningBannerIcon(name) && Boolean(catalogIconSlug(name as string));
}
