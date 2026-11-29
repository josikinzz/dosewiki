import { NextResponse } from "next/server";
import {
  OPEN_DATA_TRANSLATED_LOCALES,
  buildLocalizedOpenDataDocument,
  isOpenDataDatasetName,
} from "@server/open-data/localizedDatasets";
import { openDataDocumentResponse } from "../../shared";

export const revalidate = 86400;
export const dynamicParams = true;
export const maxDuration = 300;

export function generateStaticParams() {
  return [];
}

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ locale: string; dataset: string }> },
) {
  const { locale: localeCode, dataset } = await params;
  const locale = OPEN_DATA_TRANSLATED_LOCALES.find((entry) => entry.code === localeCode);
  const name = dataset.endsWith(".json") ? dataset.slice(0, -".json".length) : "";
  if (!locale || !isOpenDataDatasetName(name)) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  return openDataDocumentResponse(`${name}.${locale.code}`, await buildLocalizedOpenDataDocument(name, locale));
}
