import { readerParams, type ReaderProps } from "../../reader";
import DocsLicensePage, { generateMetadata as generateEnglishMetadata } from "@/app/docs/license/page";

export async function generateMetadata({ params }: ReaderProps) {
  await readerParams(params);
  return generateEnglishMetadata();
}

export default async function LocalizedDocsLicensePage({ params }: ReaderProps) {
  const { locale } = await readerParams(params);
  return (
    <div data-source-language="en" data-target-language={locale.htmlLang}>
      <DocsLicensePage />
    </div>
  );
}
