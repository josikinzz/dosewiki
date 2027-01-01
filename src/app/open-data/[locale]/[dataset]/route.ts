import { NextResponse } from "next/server";
import {
  OPEN_DATA_TRANSLATED_LOCALES,
  buildLocalizedOpenDataDocument,
  isOpenDataDatasetName,
} from "@server/open-data/localizedDatasets";
import { compressedDocument } from "@server/open-data/compressedDocument";
import { downloadHeaders, streamOpenDataDocumentResponse } from "../../shared";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

export async function GET(
  request: Request,
  { params }: { params: Promise<{ locale: string; dataset: string }> },
) {
  const { locale: localeCode, dataset } = await params;
  const locale = OPEN_DATA_TRANSLATED_LOCALES.find((entry) => entry.code === localeCode);
  const name = dataset.endsWith(".json") ? dataset.slice(0, -".json".length) : "";
  if (!locale || !isOpenDataDatasetName(name)) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  const filename = `${name}.${locale.code}`;
  if (request.method === "HEAD") {
    return new NextResponse(null, { headers: { ...downloadHeaders(filename, false), "Cache-Control": "no-store" } });
  }
  const document = await compressedDocument(filename, () => buildLocalizedOpenDataDocument(name, locale));
  return streamOpenDataDocumentResponse(filename, document);
}

export const HEAD = GET;
