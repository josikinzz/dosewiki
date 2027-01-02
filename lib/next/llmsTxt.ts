import { PUBLIC_API_LOCALES, type PublicApiLocale } from "../public-api/locales";
import { glossaryLanguages } from "../../src/features/language-glossary/languageGlossary";
import { SITE_FLAVOR_CONFIG, type SiteFlavorConfig } from "../../src/config/siteFlavor";
import { SUBSTANCE_INDEX_VIEW_PARAMS, EFFECT_INDEX_VIEW_PARAMS, REPORTS_INDEX_VIEW_PARAMS } from "../../src/utils/indexViewRoutes";

const GLOSSARY_CODES = glossaryLanguages.map((language) => `\`${language.code}\``).join(", ");

const LANGUAGE_NAMES: Readonly<Record<string, { native: string; en: string }>> = {
  en: { native: "English", en: "English" },
  "zh-Hans": { native: "简体中文", en: "Simplified Chinese" },
  ru: { native: "Русский", en: "Russian" },
  fa: { native: "فارسی", en: "Persian" },
};

function languageName(code: string): string {
  const names = LANGUAGE_NAMES[code];
  return names ? (names.native === names.en ? names.en : `${names.native} (${names.en})`) : code;
}

function mirrorLines(current: string): string {
  return PUBLIC_API_LOCALES.map((locale) => {
    const marker = locale.code === current ? " *" : "";
    return `- https://${locale.host}/ - ${languageName(locale.code)}, locale code \`${locale.code}\`${marker}`;
  }).join("\n");
}

const translatedLocales = (): PublicApiLocale[] => PUBLIC_API_LOCALES.filter((locale) => locale.code !== "en");

function exampleMirror(current: string): PublicApiLocale {
  return translatedLocales().find((locale) => locale.code === current) ?? translatedLocales()[0];
}


const API_ORIGIN = "https://dose.wiki/api/v1";

function indexViewLines(): string {
  return [
    `- /substances/group/{view} - Substance index views: ${SUBSTANCE_INDEX_VIEW_PARAMS.map(({ slug }) => slug).join(", ")}`,
    `- /effects/group/{view} - Effect index views: ${EFFECT_INDEX_VIEW_PARAMS.map(({ slug }) => slug).join(", ")}`,
    "- /effects/category/{slug} - Effect category pages",
    `- /reports/group/{view} - Experience report index views: ${REPORTS_INDEX_VIEW_PARAMS.map(({ slug }) => slug).join(", ")}`,
  ].join("\n");
}

// Shared by every flavor and language. English only: it documents URLs and
// HTTP behaviour rather than content.
function agentAccessSection(options: { languageEditions?: boolean; openData?: boolean } = {}): string {
  const { languageEditions = true, openData = true } = options;
  return `## Agent access

### Markdown
Every substance, effect, experience report, article, replication and category page,
and the home, /substances, /effects, /reports and /articles indexes, has a
Markdown twin. Append .md to the path (/lsd.md, /effects/visual-drifting.md,
/index.md for the home page) or send Accept: text/markdown to the normal URL.
The Markdown starts with YAML front matter: title, canonical (the HTML page),
english_url, locale, translation status and segment counts, api_url, license
and a disclaimer. Citations are numbered as on the HTML page. Markdown
responses are noindex and name the HTML page with Link: rel="canonical".${languageEditions ? `
Language editions work the same way: https://zh.dose.wiki/lsd.md,
https://dose.wiki/read/ar/lsd.md.` : ""}

### Client-only page parameters
These query parameters are read by page JavaScript, so a plain HTTP fetch of
the page ignores them. Use the API equivalent:
- /search?q={text} -> ${API_ORIGIN}/search?q={text}
- /reports?q={text}&substance={name}&sort={order} -> ${API_ORIGIN}/reports
  (filter the returned list client-side), or /reports.md for the full index
- /replications?viewer={slug} -> ${API_ORIGIN}/replications/{slug}
- /glossary?locale={code} -> /glossary.md?locale={code} or ${API_ORIGIN}/glossary?locale={code}

### Index views
${indexViewLines()}

### Discovery
- /llms-full.txt - One-file corpus summary of every public record, for bulk reading
- /.well-known/api-catalog - RFC 9727 API catalog (application/linkset+json)
- ${API_ORIGIN}/openapi.json - OpenAPI description of the read-only API
- /opensearch.xml - OpenSearch description for the site search
- Every public HTML page sends Link headers pointing at these, at its
  Markdown twin (rel="alternate"; type="text/markdown") and, where one exists,
  its JSON record (rel="alternate"; type="application/json").${openData ? `
- /open-data/*.json downloads are gzip-encoded; a client that does not send
  Accept-Encoding: gzip receives plain JSON.` : ""}
`;
}

function effectIndexLlmsTxt(config: SiteFlavorConfig): string {
  const { linkLabel, linkHref } = config.footer.licence;
  return `# ${config.name}

## Purpose
${config.description}
${config.name} documents subjective effects, replications of those effects,
experience reports and long-form articles. Content is educational and is not
medical advice.

## License
Content is licensed under ${linkLabel} (${linkHref}) for non-commercial reuse
with attribution. Replication media keep the rights of their credited creator
or rightsholder.

## Site Structure
- / - Home page
- /effects - Index of subjective effects
- /effects/{slug} - One subjective effect, for example /effects/visual-drifting
- /effects/category/{slug} - Effect category pages
- /replications - Replication gallery; /replications/{slug} is one replication
- /reports - Experience report index; /reports/{slug} is one report
- /articles - Articles; /articles/{slug} is one article
- /blog - Blog posts
- /{substance-slug} - Substance pages, for example /lsd
- /category/{key} - Psychoactive category pages
- /about - About ${config.name}
- /sitemap.xml - Public URL inventory

## Machine Access
${config.name} has no API of its own. Its records are the same public records
served by the read-only dose.wiki API at ${API_ORIGIN}:
- ${API_ORIGIN}/openapi.json - OpenAPI 3.1 specification
- ${API_ORIGIN}/substances/{slug} - One substance
- ${API_ORIGIN}/effects/{slug} - One subjective effect
- ${API_ORIGIN}/replications/{slug} - One replication and its rights metadata
- ${API_ORIGIN}/reports/{slug} - One experience report
- ${API_ORIGIN}/articles/{slug} - One article
- ${API_ORIGIN}/search?q={text} - Search
- ${API_ORIGIN}/meta - API version, license and disclaimer

${agentAccessSection({ languageEditions: false, openData: false })}
## Content Guidelines
- Information is provided for harm reduction and documentation purposes only
- Descriptions of effects are not recommendations to take any substance
`;
}

function englishLlmsTxt(): string {
  const mirror = exampleMirror("en");
  return `# dose.wiki - Substance Information Database for Harm Reduction

## Purpose
dose.wiki is a harm reduction focused reference database providing dosage, duration,
effects, and safety information for psychoactive substances. The goal is to provide
accurate, evidence-based information to help people make informed decisions.
Content is educational and is not medical advice.

## Languages
English is the source language. Every other language is a mirror of the same
records on its own host. Lines marked * are the host serving this file.

${mirrorLines("en")}

URLs map one to one: replace the host and keep the path. For example
https://dose.wiki/lsd is https://${mirror.host}/lsd, and
https://dose.wiki/effects/visual-drifting is https://${mirror.host}/effects/visual-drifting.
A paragraph that has not been translated yet is shown in English on the mirror.
Each host serves its own /llms.txt in its own language.

### Search engines
A translated substance, effect, editorial article, experience report or replication
page is open to search engines once it is served in the mirror's language: at
least 90% of its stored paragraphs are translated, including its title where
the title is translated. Human review is not required; the page says how much
of it a person has reviewed. Interface pages (home, the substance, effect,
report and article indexes, category, chemical class, psychoactive class and
effect category pages, the replication gallery and artist pages, About, docs
and glossary) are open once the mirror's interface catalog is at least 99%
translated. An indexable page is its own canonical URL and names its English
original (and the English page names it) with hreflang, and is listed in the
mirror's /sitemap.xml when the English page is listed in the English one. A
record page still mostly in English, search, recent changes, contributor
profiles, and paths with no translated version are noindex, follow, with
their canonical pointing at the English page. This applies only to search
engines: the API and open data always serve every translation with its status
label.

### Translation status labels
Translated records carry one of these labels, in the public API and the
translated open data files:
- human_reviewed - every paragraph of the record has a current approval from a
  human translator for that language.
- machine_translated - at least part of the record is machine translated and not
  every paragraph is human-reviewed. The segment counts say how many paragraphs
  are human_reviewed, human_needs_recheck (a human text whose English context
  changed since approval), machine_translated, or untranslated.
- untranslated - nothing is stored for that language yet; the text is English.
reviewed_at is the most recent human approval on the record, when there is one.
The English record is the reference when the two disagree.

## Site Structure

### Main Pages
- / - Home page with search and featured content
- /substances - Index of publicly listed substances
- /effects - Index of subjective effects
- /interactions - Redirects to /substances
- /reports - Structured experience report index
- /blog - Editorial articles
- /glossary - Translation glossaries for each language
- /about - About, contributors, downloads, and reuse information
- /data - Redirects to /about
- /api/v1 - Public API documentation

### Substance Articles
Each publicly listed substance has a canonical page at /{substance-slug} (for
example, /lsd, /mdma, and /ketamine). Slugs are lowercase and hyphenated. Known
aliases redirect to the canonical substance slug.

### Classification Pages
- /category/{key} - Psychoactive category pages (e.g., /category/psychedelic)
- /chemical-classes/{slug} - Chemical class pages (e.g., /chemical-classes/tryptamine)
- /psychoactive/{slug} - Psychoactive class pages
- /mechanism/{slug} - Mechanism of action pages
- /effect/{slug} redirects to /effects/{slug}
- /chemical/{key} redirects to /chemical-classes/{key}

## Data Structure

Each substance article contains structured data in the following format:

### Identification
- Common name, alternative names, and synonyms
- IUPAC name and molecular formula
- CAS number and SMILES notation

### Classification
- Psychoactive class (e.g., Psychedelic, Stimulant, Depressant)
- Chemical class (e.g., Tryptamine, Phenethylamine, Benzodiazepine)

### Dosage Information
- Route-specific dosing (oral, insufflated, intravenous, etc.)
- Dose ranges: threshold, light, moderate, strong, heavy
- Bioavailability by route
- Dosage notes and warnings

### Duration Information
- Route-specific timing
- Stages: onset, come-up, peak, offset, after-effects
- Total duration estimates

### Effects
- Subjective effects organized by category
- Sensory, cognitive, and physical effects
- Effect intensity notes

### Pharmacology
- Mechanism of action
- Half-life and metabolism
- Drug interactions

### Safety Information
- Harm potential assessment
- Addiction liability
- Toxicity information
- Risk factors and contraindications

### Legality
- International scheduling status
- Country-specific legal status

### Citations
- Academic and institutional sources
- Links to primary research

## Machine Access

- /api/v1 - Human-readable API documentation
- /api/v1/openapi.json - OpenAPI 3.1 specification
- /api/v1/substances - Cursor-paginated JSON previews of publicly listed
  substances; accepts \`limit\` (1-100) and the opaque \`cursor\` returned by the
  previous page
- /api/v1/substances/{slug}?locale={code} - One complete article. Without
  \`locale\` the response is English. With a mirror locale code it is the
  translated record plus a \`translation\` object (status, segment counts,
  reviewed_at, the mirror URL, and the English URLs). Every record lists
  \`available_languages\`. An unsupported locale returns 400 with the supported list.
- /api/v1/replications/{slug}?locale={code} - One replication, same locale rules
- /api/v1/effects, /api/v1/effects/{slug} - Subjective effects
- /api/v1/reports, /api/v1/reports/{slug} - Published experience reports
- /api/v1/articles/{slug} - One editorial article
- /api/v1/categories/{key} - One psychoactive category and its substances
- /api/v1/search?q={text}&locale={code} - Search across substances, effects,
  categories, reports and contributors. In a mirror locale it also matches
  approved glossary renderings, accepted variants and translated names, and
  returns the canonical page for each match.
- /api/v1/glossary?locale={code} - The approved translation glossary: English
  term, approved rendering, accepted variants, English aliases, and kind
- /open-data/SubstanceIndex.json - Substance dataset download
- /open-data/EffectIndex.json - Subjective-effect dataset download
- /open-data/TripReports.json - Published trip-report dataset download
- /open-data/Glossary.json - Approved translation glossary for every language
- /open-data/{locale}/{dataset}.json - Translated copy of a dataset (for example
  /open-data/${mirror.code}/EffectIndex.json), each item labelled with its
  translation status
- /sitemap.xml - Canonical public URL inventory. Each mirror host serves its
  own /sitemap.xml listing its translated pages that search engines may index.
- Substance and effect pages - Server-rendered content and schema.org JSON-LD

There is no /open-data index page. The /data route redirects to the Downloads
section on /about.

## Translation Glossary
The glossary is the fixed vocabulary every translation of dose.wiki uses: for
each English term, the approved rendering in each language, the other accepted
forms, and the kind of term. Only approved rows are public; drafts are not.
Read these forms instead of the /glossary HTML page, which is much larger.
- /glossary.md - Markdown index of every glossary language with links
- /glossary.md?locale={code} - One language as a compact Markdown table: English
  term, kind, rendering, also accepted, English aliases, review state. On a
  mirror host /glossary.md is that mirror's language.
- /glossary.md?locale=en - English definitions: what each term means on dose.wiki
- /api/v1/glossary?locale={code}&term={English term} - How one term is rendered.
  term is exact and case-insensitive and also matches English aliases.
- /api/v1/glossary?locale={code}&q={text}&kind={kind}&limit={n}&offset={n} -
  Search English terms, renderings, variants and aliases; filter by one or more
  comma-separated kinds (meta.kinds lists them); page with limit and offset.
  /glossary.md takes the same parameters.
- /api/v1/glossary - Every language as JSON; /open-data/Glossary.json is the
  same rows as a download
Glossary language codes: ${GLOSSARY_CODES}.

${agentAccessSection()}
## Content Guidelines

- Information is provided for harm reduction purposes only
- Content is sourced from academic literature and established databases
- Dosage information should not be interpreted as recommendations
- Users should always verify information from multiple sources

## Technical Notes

- The site uses server-rendered Next.js routes
- Substance and effect pages expose readable HTML without client-side JavaScript
- Substance pages include Article JSON-LD with public citation URLs; translated
  substance pages carry the same JSON-LD with inLanguage, translationOfWork
  pointing at the English page, and the translation status
- Index pages include ItemList JSON-LD
- Sitemap available at /sitemap.xml

## Contact

For questions or corrections, please visit the About page at /about.
`;
}

function chineseLlmsTxt(current: PublicApiLocale): string {
  return `# dose.wiki 简体中文镜像 - 面向减害的精神活性物质资料库

## 用途
dose.wiki 是一个以减害为目的的参考资料库，提供精神活性物质的剂量、持续时间、
效果和安全信息。本站内容仅供教育参考，不构成医疗建议。

## 语言
英文是源语言。其他语言是同一批记录在各自主机上的镜像。标有 * 的是提供本文件的主机。

${mirrorLines(current.code)}

各语言的网址一一对应：换主机名，保留路径。例如 https://dose.wiki/lsd 对应
https://${current.host}/lsd，https://dose.wiki/effects/visual-drifting 对应
https://${current.host}/effects/visual-drifting。尚未翻译的段落在镜像上以英文显示。
每个主机都用自己的语言提供 /llms.txt。

### 翻译状态标签
公共 API 和翻译后的开放数据文件为每条翻译记录标注以下状态之一（标签值保持英文）：
- human_reviewed：该记录的每个段落都有这一语言的人工译者的有效审核。
- machine_translated：记录至少部分为机器翻译，且并非每个段落都经人工审核。
  段落计数分别给出 human_reviewed（人工审核）、human_needs_recheck（人工译文，
  但审核后英文上下文有变动）、machine_translated（机器翻译）和 untranslated（未翻译）的数量。
- untranslated：这一语言尚无存储的译文，显示英文。
reviewed_at 是该记录最近一次人工审核的时间（如有）。两种语言不一致时，以英文记录为准。

## 网站结构
- / - 首页，含搜索和精选内容
- /substances - 公开物质索引
- /effects - 主观效果索引
- /reports - 体验报告索引
- /glossary - 各语言的翻译术语表
- /about - 关于本站、贡献者、下载和再利用信息
- /{物质 slug} - 每种物质的文章页，例如 /lsd、/mdma、/ketamine。slug 为小写英文，用连字符连接。
- /category/{key}、/chemical-classes/{slug}、/psychoactive/{slug} - 分类页面

每篇物质文章包含：识别信息（名称、别名、分子式、CAS、SMILES）、分类、按给药途径的剂量、
持续时间、主观效果、药理学、相互作用、耐受性、危害评估、法律地位和参考文献。

## 机器访问
- https://dose.wiki/api/v1 - API 说明文档（英文）
- https://dose.wiki/api/v1/openapi.json - OpenAPI 3.1 规范
- https://dose.wiki/api/v1/substances/{slug}?locale=${current.code} - 一篇完整文章的${languageName(current.code)}版本，
  附带 \`translation\` 对象（状态、段落计数、reviewed_at、镜像网址和英文网址）。
  不带 \`locale\` 时返回英文。每条记录都列出 \`available_languages\`。
  不支持的 locale 返回 400 和支持列表。
- https://dose.wiki/api/v1/replications/{slug}?locale=${current.code} - 单个效果重现作品，规则相同
- https://dose.wiki/api/v1/search?q={文本}&locale=${current.code} - 搜索物质、效果、分类、报告和贡献者；
  也匹配已批准的术语译名、可接受的异体译名和翻译后的名称，并返回对应的规范页面
- https://dose.wiki/api/v1/glossary?locale=${current.code} - 已批准的翻译术语表：英文术语、批准译名、
  可接受的异体译名、英文别名和类别
- https://dose.wiki/open-data/Glossary.json - 所有语言的已批准术语表下载
- https://dose.wiki/open-data/${current.code}/SubstanceIndex.json、EffectIndex.json、TripReports.json -
  翻译后的数据集，每条记录带翻译状态
- https://dose.wiki/open-data/SubstanceIndex.json 等 - 英文原始数据集
- https://${current.host}/sitemap.xml - 本镜像中已翻译、可被搜索引擎收录的页面

## 翻译术语表
术语表是 dose.wiki 所有译文共用的固定词汇：每个英文术语在各语言中的批准译名、其他可接受的写法以及术语类别。
只公开已批准的条目，草稿不公开。请读取以下格式，而不是体积大得多的 /glossary 网页。
- https://${current.host}/glossary.md - 本镜像语言的术语表，紧凑的 Markdown 表格：英文术语、类别、译名、
  其他可接受写法、英文别名和审核状态
- https://dose.wiki/glossary.md - 所有术语表语言的索引；https://dose.wiki/glossary.md?locale=en 为英文释义
- https://dose.wiki/api/v1/glossary?locale=${current.code}&term={英文术语} - 查询单个术语的译名，
  term 精确匹配、不区分大小写，也匹配英文别名
- https://dose.wiki/api/v1/glossary?locale=${current.code}&q={文本}&kind={类别}&limit={n}&offset={n} -
  在英文术语、译名、异体译名和别名中搜索，按一个或多个以逗号分隔的类别筛选（meta.kinds 列出全部类别），
  用 limit 和 offset 分页；/glossary.md 接受相同的参数
术语表语言代码：${GLOSSARY_CODES}。

## 收录说明
物质、效应、编辑文章、体验报告和再现作品页面以本镜像的语言提供后即允许搜索引擎收录：
已存储段落中至少 90% 已翻译，标题需要翻译时标题也已翻译。收录不要求人工审核，页面会注明
其中经人工审核的部分。界面页面（首页、物质、效应、报告和文章索引，分类、化学类别、精神活性类别和
效应类别页面，再现作品库和创作者页面，关于、文档和术语表）在本镜像的界面文案至少 99% 已翻译时
允许收录。可收录的页面以自身网址为规范网址，并与英文原页通过 hreflang 互相标注；英文页面列入英文
站点地图时，它也列入本镜像的 /sitemap.xml。仍以英文为主的记录页面、搜索、最近更改、贡献者页面以及
没有翻译版本的路径标记为 noindex, follow，规范网址指向英文页面。
这一限制只针对搜索引擎，API 和开放数据始终提供全部译文及其状态标签。

${agentAccessSection()}
## 内容说明
- 信息仅用于减害目的
- 剂量信息不应被理解为推荐
- 请始终从多个来源核实信息
`;
}

function russianLlmsTxt(current: PublicApiLocale): string {
  return `# dose.wiki на русском - справочник о психоактивных веществах для снижения вреда

## Назначение
dose.wiki - справочная база, ориентированная на снижение вреда: дозировки,
продолжительность, эффекты и сведения о безопасности психоактивных веществ.
Материалы носят образовательный характер и не являются медицинской рекомендацией.

## Языки
Исходный язык - английский. Остальные языки - зеркала тех же записей, каждое на
своём хосте. Звёздочкой (*) отмечен хост, который отдаёт этот файл.

${mirrorLines(current.code)}

Адреса соответствуют один к одному: меняется хост, путь остаётся прежним. Например,
https://dose.wiki/lsd - это https://${current.host}/lsd, а
https://dose.wiki/effects/visual-drifting - это https://${current.host}/effects/visual-drifting.
Абзацы, которые ещё не переведены, показываются на зеркале по-английски.
Каждый хост отдаёт свой /llms.txt на своём языке.

### Метки статуса перевода
Публичный API и переведённые файлы открытых данных помечают каждую переведённую
запись одной из меток (значения меток остаются английскими):
- human_reviewed - каждый абзац записи имеет действующее одобрение переводчика-человека
  для этого языка.
- machine_translated - запись хотя бы частично переведена машиной, и не каждый абзац
  проверен человеком. Счётчики сегментов показывают, сколько абзацев human_reviewed
  (проверено человеком), human_needs_recheck (текст человека, у которого после одобрения
  изменился английский контекст), machine_translated (машинный перевод) и untranslated
  (не переведено).
- untranslated - для этого языка ничего не сохранено, текст английский.
reviewed_at - время последнего одобрения человеком, если оно есть. При расхождении
ориентиром служит английская запись.

## Структура сайта
- / - главная страница с поиском
- /substances - указатель веществ
- /effects - указатель субъективных эффектов
- /reports - указатель отчётов о трипах
- /glossary - глоссарии перевода для каждого языка
- /about - о проекте, участники, загрузки и условия повторного использования
- /{slug вещества} - статья о веществе, например /lsd, /mdma, /ketamine. Slug пишется
  латиницей в нижнем регистре через дефис.
- /category/{key}, /chemical-classes/{slug}, /psychoactive/{slug} - страницы классификации

Каждая статья о веществе содержит: идентификацию (названия, синонимы, формулу, CAS,
SMILES), классификацию, дозировки по способам введения, продолжительность, субъективные
эффекты, фармакологию, взаимодействия, толерантность, оценку вреда, правовой статус и
источники.

## Машинный доступ
- https://dose.wiki/api/v1 - документация API (на английском)
- https://dose.wiki/api/v1/openapi.json - спецификация OpenAPI 3.1
- https://dose.wiki/api/v1/substances/{slug}?locale=${current.code} - полная статья на языке
  ${languageName(current.code)} с объектом \`translation\` (статус, счётчики сегментов,
  reviewed_at, адрес на зеркале и английские адреса). Без \`locale\` ответ английский.
  Каждая запись перечисляет \`available_languages\`. Неподдерживаемый locale даёт 400
  со списком поддерживаемых.
- https://dose.wiki/api/v1/replications/{slug}?locale=${current.code} - одна репликация, те же правила
- https://dose.wiki/api/v1/search?q={текст}&locale=${current.code} - поиск по веществам, эффектам,
  категориям, отчётам и участникам; также находит одобренные переводы терминов глоссария,
  допустимые варианты и переведённые названия и возвращает каноническую страницу
- https://dose.wiki/api/v1/glossary?locale=${current.code} - одобренный глоссарий перевода:
  английский термин, одобренный перевод, допустимые варианты, английские синонимы и вид
- https://dose.wiki/open-data/Glossary.json - одобренный глоссарий для всех языков
- https://dose.wiki/open-data/${current.code}/SubstanceIndex.json, EffectIndex.json, TripReports.json -
  переведённые наборы данных, у каждой записи есть статус перевода
- https://dose.wiki/open-data/SubstanceIndex.json и другие - исходные английские наборы данных
- https://${current.host}/sitemap.xml - переведённые страницы этого зеркала, открытые
  для поисковых систем

## Глоссарий перевода
Глоссарий - это закреплённая лексика, которой пользуются все переводы dose.wiki: для каждого
английского термина одобренный перевод на каждый язык, другие допустимые варианты и вид термина.
Публикуются только одобренные строки, черновики не публикуются. Читайте эти форматы вместо
HTML-страницы /glossary, которая намного больше.
- https://${current.host}/glossary.md - глоссарий языка этого зеркала компактной таблицей Markdown:
  английский термин, вид, перевод, допустимые варианты, английские синонимы, статус проверки
- https://dose.wiki/glossary.md - список всех языков глоссария; https://dose.wiki/glossary.md?locale=en -
  английские определения
- https://dose.wiki/api/v1/glossary?locale=${current.code}&term={английский термин} - перевод одного
  термина; term сравнивается точно, без учёта регистра, и совпадает также с английскими синонимами
- https://dose.wiki/api/v1/glossary?locale=${current.code}&q={текст}&kind={вид}&limit={n}&offset={n} -
  поиск по английским терминам, переводам, вариантам и синонимам, фильтр по одному или нескольким
  видам через запятую (meta.kinds перечисляет их), постраничный вывод через limit и offset;
  /glossary.md принимает те же параметры
Коды языков глоссария: ${GLOSSARY_CODES}.

## Индексация
Страницы веществ, эффектов, редакционных статей, отчётов о трипах и репликаций открыты
поисковым системам, когда они показываются на языке зеркала: переведено не менее 90%
сохранённых абзацев, включая заголовок, если он переводится. Проверка человеком для этого
не нужна; на странице указано, какая её часть проверена человеком. Страницы интерфейса (главная,
указатели веществ, эффектов, отчётов и статей, страницы категорий, химических классов,
психоактивных классов и категорий эффектов, галерея репликаций и страницы авторов, «О проекте»,
документация и глоссарий) открыты, когда каталог интерфейса зеркала переведён не менее чем на 99%.
Канонический адрес такой страницы - собственный, с английской страницей она связана через hreflang,
а в /sitemap.xml зеркала она попадает, если английская страница есть в английской карте сайта.
Страницы записей, которые пока в основном на английском, поиск, свежие правки, профили участников
и пути без переведённой версии помечены noindex, follow, а канонический адрес указывает на
английскую страницу. Это ограничение касается только поисковых систем:
API и открытые данные всегда отдают все переводы с метками статуса.

${agentAccessSection()}
## О содержании
- Информация предназначена только для снижения вреда
- Сведения о дозировках не являются рекомендацией
- Всегда сверяйтесь с несколькими источниками
`;
}

function persianLlmsTxt(current: PublicApiLocale): string {
  return `# dose.wiki به زبان فارسی - پایگاه اطلاعات مواد روان‌گردان و روان‌فعال برای کاهش آسیب

## هدف
dose.wiki یک پایگاه مرجع با تمرکز بر کاهش آسیب است که اطلاعات دوز، مدت اثر، اثرات و ایمنی
مواد روان‌فعال را ارائه می‌دهد. محتوا صرفاً جنبه آموزشی دارد و توصیه پزشکی محسوب نمی‌شود.

## زبان‌ها
زبان منبع انگلیسی است. سایر زبان‌ها آینه همان رکوردها روی دامنه اختصاصی خود هستند.
خطی که با * مشخص شده، میزبان ارائه‌دهنده این فایل است.

${mirrorLines(current.code)}

نشانی‌ها یک‌به‌یک متناظرند: نام میزبان تغییر می‌کند و مسیر ثابت می‌ماند. برای نمونه
https://dose.wiki/lsd معادل https://${current.host}/lsd است و
https://dose.wiki/effects/visual-drifting معادل https://${current.host}/effects/visual-drifting.
بندهایی که هنوز ترجمه نشده‌اند در آینه به زبان انگلیسی نمایش داده می‌شوند.
هر میزبان فایل /llms.txt خود را به زبان خودش ارائه می‌دهد.

### برچسب‌های وضعیت ترجمه
API عمومی و فایل‌های داده باز ترجمه‌شده هر رکورد را با یکی از این برچسب‌ها مشخص می‌کنند (مقادیر برچسب انگلیسی می‌مانند):
- human_reviewed: هر بند این رکورد تایید جاری یک مترجم انسانی برای این زبان را دارد.
- machine_translated: دست‌کم بخشی از رکورد به صورت ماشینی ترجمه شده و همه بندها توسط انسان بازبینی نشده‌اند.
  شمارش بخش‌ها تعداد بندهای human_reviewed، human_needs_recheck، machine_translated و untranslated را نشان می‌دهد.
- untranslated: هنوز ترجمه‌ای برای این زبان ذخیره نشده و متن به انگلیسی است.
reviewed_at زمان آخرین تایید انسانی روی رکورد (در صورت وجود) است. در صورت اختلاف، رکورد انگلیسی مرجع است.

## ساختار سایت
- / - صفحه اصلی با جستجو و محتوای برگزیده
- /substances - فهرست مواد
- /effects - فهرست اثرات ذهنی
- /reports - فهرست گزارش‌های تجربه
- /glossary - واژه‌نامه‌های ترجمه برای هر زبان
- /about - درباره پروژه، مشارکت‌کنندگان، دانلودها و شرایط استفاده مجدد
- /{slug ماده} - مقاله هر ماده، مانند /lsd، /mdma و /ketamine
- /category/{key}، /chemical-classes/{slug}، /psychoactive/{slug} - صفحات دسته‌بندی

## دسترسی ماشینی
- https://dose.wiki/api/v1 - مستندات API عمومی (به انگلیسی)
- https://dose.wiki/api/v1/openapi.json - مشخصات OpenAPI 3.1
- https://dose.wiki/api/v1/substances/{slug}?locale=${current.code} - مقاله کامل به زبان ${languageName(current.code)}
  همراه با شیء \`translation\` (وضعیت، شمارش بخش‌ها، reviewed_at، نشانی آینه و نشانی‌های انگلیسی).
- https://dose.wiki/api/v1/replications/{slug}?locale=${current.code} - یک بازآفرینی با همان قواعد زبان
- https://dose.wiki/api/v1/search?q={متن}&locale=${current.code} - جستجو در مواد، اثرات، دسته‌ها، گزارش‌ها و مشارکت‌کنندگان
- https://dose.wiki/api/v1/glossary?locale=${current.code} - واژه‌نامه تاییدشده ترجمه
- https://dose.wiki/open-data/Glossary.json - واژه‌نامه تاییدشده برای همه زبان‌ها
- https://dose.wiki/open-data/${current.code}/SubstanceIndex.json، EffectIndex.json و TripReports.json -
  مجموعه‌داده‌های ترجمه‌شده با برچسب وضعیت ترجمه
- https://${current.host}/sitemap.xml - صفحات ترجمه‌شده و قابل نمایه‌سازی این آینه

## واژه‌نامه ترجمه
واژه‌نامه مجموعه اصطلاحات ثابت برای همه ترجمه‌های dose.wiki است. تنها ردیف‌های تاییدشده عمومی هستند و پیش‌نویس‌ها عمومی نیستند.
- https://${current.host}/glossary.md - واژه‌نامه این زبان در قالب جدول Markdown فشرده
- https://dose.wiki/glossary.md - فهرست همه زبان‌های واژه‌نامه؛ https://dose.wiki/glossary.md?locale=en تعاریف انگلیسی
- https://dose.wiki/api/v1/glossary?locale=${current.code}&term={اصطلاح انگلیسی} - ترجمه یک اصطلاح مشخص
کد زبان‌های واژه‌نامه: ${GLOSSARY_CODES}.

## نمایه‌سازی
صفحات مواد، اثرات، مقالات، گزارش‌های تجربه و بازآفرینی‌ها پس از ترجمه دست‌کم 90% بندها (و عنوان در صورت قابل ترجمه بودن)
برای موتورهای جستجو باز می‌شوند. صفحات رابط کاربری نیز پس از ترجمه دست‌کم 99% کاتالوگ رابط کاربری قابل نمایه‌سازی هستند.
صفحاتی که هنوز عمدتاً به انگلیسی هستند، جستجو، تغییرات اخیر و نمایه‌های مشارکت‌کنندگان دارای noindex, follow هستند.

${agentAccessSection()}
## راهنمای محتوا
- اطلاعات صرفاً برای کاهش آسیب و آموزش ارائه می‌شود
- اطلاعات دوز نباید به عنوان توصیه مصرف تلقی شود
- همیشه اطلاعات را از چندین منبع معتبر بررسی کنید
`;
}

export function buildLlmsTxt(localeCode: string, config: SiteFlavorConfig = SITE_FLAVOR_CONFIG): string {
  if (config.flavor === "effectindex") return effectIndexLlmsTxt(config);
  const locale = PUBLIC_API_LOCALES.find((entry) => entry.code === localeCode);
  if (!locale || locale.code === "en") return englishLlmsTxt();
  if (locale.code === "zh-Hans") return chineseLlmsTxt(locale);
  if (locale.code === "ru") return russianLlmsTxt(locale);
  if (locale.code === "fa") return persianLlmsTxt(locale);
  return englishLlmsTxt();
}
