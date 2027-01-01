import { SmartLink } from "@/components/common/SmartLink";
import { notFound } from "next/navigation";

import { buildPublicPageMetadata } from "@server/next/publicSite";
import { pageSocialCardImage } from "@/data/mappings/pageSocialCardUrl";
import { getMoleculePackDownloadStats, getMoleculePackSlugs } from "@server/open-data/downloadStats";
import { getTranslationPacks, getTranslationSamples } from "@server/next/translationPacks";
import { Bilingual, DownloadsCatalogue, ExternalLink } from "./DownloadsCatalogue";
import { getCopyByKeys } from "@server/next/copyBlocks";
import { AppImage } from "@/components/common/AppImage";
import { PublicMarkdownBody } from "@/components/pages/PublicMarkdownBody";
import { ConsoleGreeting, CountUp, MoleculeCarousel, Signature } from "./ChinaDelight";
import { Icon } from "@/components/common/Icon";
import "./china.css";
import { PublicContentShell } from "@/components/layout/PublicPagePrimitives";
import { Button } from "@/components/ui/button";
import { SITE_FLAVOR_CONFIG } from "@/config/siteFlavor";
import { formatFileSize } from "@/utils/fileSize";

export const revalidate = 86400;

const SHOWS_DOWNLOADS = SITE_FLAVOR_CONFIG.about.showOpenData;

const CAROUSEL_SIZE = 14;

const PSYCHONAUTWIKI_ARCHIVE = "https://psychonautwiki.rip";

function drawMolecules(slugs: readonly string[], size: number): string[] {
  const pool = [...slugs];
  for (let i = pool.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool.slice(0, size);
}

export async function generateMetadata() {
  if (!SHOWS_DOWNLOADS) {
    notFound();
  }

  return buildPublicPageMetadata({
    title: "dose.wiki/china",
    description: "The dose.wiki datasets, each in Simplified Chinese and in English, as JSON and as FreeODwiki Markdown.",
    pathname: "/china",
    noIndex: true,
    socialImage: pageSocialCardImage("china", "dose.wiki 简体中文数据集 · Download the dataset"),
  });
}

export default async function DownloadsPage() {
  if (!SHOWS_DOWNLOADS) {
    notFound();
  }

  const copy = await getCopyByKeys(["china-statement-zh", "china-statement-en"]);
  const statementDate = new Date("2026-09-09T12:00:00Z");
  const translations = getTranslationPacks();
  const samples = getTranslationSamples();
  const molecules = getMoleculePackDownloadStats();
  const carousel = drawMolecules(getMoleculePackSlugs(), CAROUSEL_SIZE);

  return (
    <PublicContentShell focusTarget width="wide" className="space-y-16">
      <AppImage
        src="/images/downloads/dosewiki-freeodwiki-banner.webp"
        alt=""
        width={1608}
        height={618}
        priority
        unoptimized
        sizes="(min-width: 1024px) 60vw, 100vw"
        className="theme-cutout-glow theme-china-banner mx-auto h-auto w-full lg:w-2/3"
      />
      <p className="sr-only">
        <span lang="zh-Hans">dose.wiki 与 FreeODwiki</span> · dose.wiki and FreeODwiki
      </p>

      <ConsoleGreeting />
      {translations ? (
        <DownloadsCatalogue translations={translations} samples={samples?.samples ?? {}} />
      ) : (
        <section aria-label="Datasets" className="space-y-5">
          <div className="space-y-3">
            <Bilingual as="h2" zh="数据集" en="Datasets" className="theme-accent-heading font-display text-2xl font-semibold leading-tight" />
            <Bilingual
              as="p"
              zh="简体中文与英文的 JSON 数据可在“关于”页面下载。"
              en="The JSON datasets, in Simplified Chinese and English, are on the About page."
              className="theme-text-secondary max-w-[68ch] text-sm leading-6"
            />
          </div>
          <Button asChild variant="default" size="lg" className="justify-start self-start">
            <SmartLink href="/about#data">
              <Icon icon="charm:download" size={20} aria-hidden="true" />
              JSON
            </SmartLink>
          </Button>
        </section>
      )}

      <section aria-label="Molecule drawings" className="space-y-2">
        <MoleculeCarousel slugs={carousel} />
        <div className="space-y-3">
          <div className="flex items-center gap-4">
            <Icon icon="lucide:hexagon" size={40} className="theme-accent-heading shrink-0" aria-hidden="true" />
            <Bilingual
              as="h2"
              zh="分子结构图"
              en="Molecule drawings"
              className="theme-accent-heading font-display text-2xl font-semibold leading-tight"
            />
          </div>
          <Bilingual
            as="p"
            zh="每种物质一张结构图，SVG 格式，含浅色、深色和教科书标准三种配色。没有需要翻译的文字。"
            en="One structure drawing per substance, as SVG, in light-mode, dark-mode and textbook colourways. No text to translate."
            className="theme-text-secondary max-w-[68ch] text-sm leading-6"
          />
        </div>
        <div className="flex flex-col gap-2">
          <Button asChild variant="default" size="lg" className="justify-start self-start">
            <a href="/dosewiki-molecules.zip" download="dosewiki-molecules.zip">
              <Icon icon="charm:download" size={20} aria-hidden="true" />
              SVG
            </a>
          </Button>
          <p className="theme-text-faint text-xs">
            <CountUp value={molecules.count} /> <span lang="zh-Hans">张</span> · <CountUp value={molecules.count} /> drawings ·{" "}
            {formatFileSize(molecules.bytes)}
          </p>
        </div>
      </section>

      {translations?.offline && (
        <section aria-label="Offline edition" className="space-y-2">
          <div className="space-y-3">
            <div className="flex items-center gap-4">
              <Icon icon="lucide:file-text" size={40} className="theme-accent-heading shrink-0" aria-hidden="true" />
              <Bilingual
                as="h2"
                zh="单文件离线版"
                en="Single-file offline edition"
                className="theme-accent-heading font-display text-2xl font-semibold leading-tight"
              />
            </div>
            <Bilingual
              as="p"
              zh="整个中文站装进一个 HTML 文件：全部物质、效应、体验报告与文章，附分子结构图与搜索，界面仿照 dose.wiki。下载后直接用浏览器打开，无需联网。"
              en="The whole Chinese site in one HTML file: every substance, effect, report and article, with molecule drawings and search, laid out like dose.wiki. Download it and open it in a browser; no connection needed."
              className="theme-text-secondary max-w-[68ch] text-sm leading-6"
            />
          </div>
          <div className="flex flex-col gap-2">
            <Button asChild variant="default" size="lg" className="justify-start self-start">
              <a href={translations.offline.href} download={translations.offline.file}>
                <Icon icon="charm:download" size={20} aria-hidden="true" />
                HTML
              </a>
            </Button>
            <p className="theme-text-faint text-xs">
              <CountUp value={translations.packs.reduce((total, pack) => total + pack.translated.items, 0)} /> <span lang="zh-Hans">条</span> ·{" "}
              {formatFileSize(translations.offline.bytes)}
            </p>
          </div>
        </section>
      )}

      <section aria-label="A statement from Josie Kins" className="border-dose-divider space-y-8 border-t pt-12">
        <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] lg:gap-12">
          <div lang="zh-Hans">
            <PublicMarkdownBody
              content={copy.text("china-statement-zh")}
              className="max-w-none"
            />
          </div>
          <div className="flex flex-col items-center gap-3 text-center lg:sticky lg:top-24 lg:self-start">
            <AppImage
              src="/profile-avatars/josie/avatar.webp"
              alt=""
              width={96}
              height={96}
              unoptimized
              className="h-24 w-24 rounded-full"
            />
            <Signature watch="china-statement-end" />
            <p className="theme-text-secondary text-xs leading-5">
              <span lang="zh-Hans">
                dose.wiki 与 <ExternalLink href={PSYCHONAUTWIKI_ARCHIVE}>PsychonautWiki</ExternalLink> 创始人
              </span>
              <br />
              Founder of dose.wiki and <ExternalLink href={PSYCHONAUTWIKI_ARCHIVE}>PsychonautWiki</ExternalLink>
              <br />
              <time dateTime={statementDate.toISOString().slice(0, 10)}>
                <span lang="zh-Hans">{statementDate.toLocaleDateString("zh-CN", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" })}</span> ·{" "}
                {statementDate.toLocaleDateString("en-GB", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" })}
              </time>
            </p>
          </div>
          <div>
            <PublicMarkdownBody content={copy.text("china-statement-en")} className="max-w-none" />
            <div id="china-statement-end" aria-hidden="true" className="h-px" />
          </div>
        </div>
      </section>
    </PublicContentShell>
  );
}
