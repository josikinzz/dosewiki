import { readerParams, type ReaderProps } from "../../reader";
import DocsCodePage, { generateMetadata as generateEnglishMetadata } from "@/app/docs/code/page";

export async function generateMetadata({ params }: ReaderProps) {
  await readerParams(params);
  return generateEnglishMetadata();
}

export default async function LocalizedDocsCodePage({ params }: ReaderProps) {
  const { locale } = await readerParams(params);
  return (
    <div data-source-language="en" data-target-language={locale.htmlLang}>
      <DocsCodePage />
    </div>
  );
}
