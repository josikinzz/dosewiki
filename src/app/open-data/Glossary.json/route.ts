import { buildGlossaryOpenDataDocument } from "@server/open-data/localizedDatasets";
import { openDataDocumentResponse } from "../shared";

export const revalidate = 3600;

export async function GET() {
  return openDataDocumentResponse("Glossary", await buildGlossaryOpenDataDocument());
}
