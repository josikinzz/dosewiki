import type { Metadata } from "next";
import { buildPublicPageMetadata } from "./publicSite";

type MetadataInput = {
  title: string;
  description: string;
  pathname: string;
  noIndex?: boolean;
  socialPath?: string;
};

export function buildPageMetadata({ title, description, pathname, socialPath, noIndex = false }: MetadataInput): Metadata {
  return buildPublicPageMetadata({ title, description, pathname, socialPath, noIndex });
}
