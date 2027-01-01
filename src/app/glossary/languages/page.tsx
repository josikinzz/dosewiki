import { buildPublicPageMetadata } from "@server/next/publicSite";
import { readPublicLanguageDirectory } from "@server/translation/publicGlossary";
import { PublicContentShell } from "@/components/layout/PublicPagePrimitives";
import { PageHeader } from "@/components/layout/PageHeader";
import { glossaryHref } from "@/features/language-glossary/glossaryRoutes";
export const revalidate = 60;
export const metadata = buildPublicPageMetadata({
  title: "Language glossaries",
  description: "Explore vocabulary and help reviewers improve translations.",
  pathname: "/glossary/languages",
});

const ROW_CLASS =
  "theme-text-primary theme-focus-ring -mx-2 flex min-h-14 items-center justify-between gap-4 rounded-control px-2 py-3 transition-colors hover:bg-dose-surface-muted/60";

export default async function Page() {
  const languages = await readPublicLanguageDirectory();
  return (
    <PublicContentShell focusTarget width="standard">
      <PageHeader
        title="Language glossaries"
        description="Explore vocabulary and help reviewers improve translations."
      />
      <ul className="divide-y divide-dose-border">
        <li>
          <a className={ROW_CLASS} href="https://dose.wiki/glossary">
            English reference glossary
          </a>
        </li>
        {languages.map((language) => (
          <li key={language.code}>
            <a href={glossaryHref(language.code)} className={ROW_CLASS}>
              <span>
                <bdi lang={language.code} dir={language.direction}>
                  {language.nativeName}
                </bdi>{" "}
                · {language.name}
              </span>
              <span className="theme-text-muted shrink-0 text-sm tabular-nums">
                {language.checked} of {language.total} checked
              </span>
            </a>
          </li>
        ))}
      </ul>
      {!languages.length ? (
        <p className="theme-text-muted mt-6">
          No language glossaries are available yet.
        </p>
      ) : null}
    </PublicContentShell>
  );
}
