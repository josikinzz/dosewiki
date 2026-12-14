import { readerParams, type ReaderProps } from "../../reader";
import DocsHowPage, { generateMetadata as generateEnglishMetadata } from "@/app/docs/how/page";

export async function generateMetadata({ params }: ReaderProps) {
  await readerParams(params);
  return generateEnglishMetadata();
}

export default async function LocalizedDocsHowPage({ params }: ReaderProps) {
  const { locale } = await readerParams(params);
  return (
    <div data-source-language="en" data-target-language={locale.htmlLang}>
      <DocsHowPage />
    </div>
  );
}
