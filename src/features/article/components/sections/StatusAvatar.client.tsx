"use client";

import { useState } from "react";
import { ContributorAvatar } from "@/components/layout/PublicPagePrimitives";

export function StatusAvatar({
  imageUrl,
  name,
}: {
  imageUrl?: string | null;
  name: string;
}) {
  const [failed, setFailed] = useState<string | null>();
  return (
    <div aria-hidden onErrorCapture={() => setFailed(imageUrl)}>
      <ContributorAvatar
        imageUrl={imageUrl === failed ? null : imageUrl}
        name={name}
        size="xs"
      />
    </div>
  );
}
