"use client";

import { SmartLink, type SmartLinkProps } from "@/components/common/SmartLink";
import { rememberViewerOpener } from "../viewerReturn";

/** A link that opens the viewer on another page; closing it returns here. */
export function ViewerEntryLink({ slug, children, ...props }: Omit<SmartLinkProps, "onClick"> & { slug: string }) {
  return (
    <SmartLink {...props} onClickCapture={(event) => rememberViewerOpener(event, slug)}>
      {children}
    </SmartLink>
  );
}
