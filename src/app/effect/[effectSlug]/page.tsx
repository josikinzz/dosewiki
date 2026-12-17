import { redirect } from "next/navigation";
import { getLegacyRedirectTarget } from "@server/next/statusRedirectPolicy";
import { renderEditorOnRequest, routeStaticParams, EDITOR_DYNAMIC_PROBE } from "@server/next/staticParams";

export const dynamicParams = true;

export async function generateStaticParams() {
  return routeStaticParams({ effectSlug: EDITOR_DYNAMIC_PROBE }, () => []);
}

type LegacyEffectRedirectProps = {
  params: Promise<{
    effectSlug: string;
  }>;
};

export default async function LegacyEffectRedirectPage({ params }: LegacyEffectRedirectProps) {
  await renderEditorOnRequest();
  const { effectSlug } = await params;
  redirect(getLegacyRedirectTarget("legacy-effect", { effectSlug }));
}
