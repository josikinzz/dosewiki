import { NextResponse } from "next/server";
import { enforceRateLimit } from "@server/http/nextRateLimit";
import { applyPublicApiCors, getPublicApiCorsHeaders, getPublicApiResponseHeaders } from "@server/public-api/v1";
import { PUBLIC_API_LOCALE_CODES } from "@server/public-api/locales";

export const runtime = "nodejs";

export function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: getPublicApiCorsHeaders() });
}

const slugParameter = { name: "slug", in: "path", required: true, schema: { type: "string", pattern: "^[a-z0-9]+(?:-[a-z0-9]+)*$" } };
const jsonResponse = (schema: object, description: string) => ({ description, content: { "application/json": { schema } } });
const ref = (name: string) => ({ $ref: `#/components/schemas/${name}` });
const reportSlugParameter = { name: "slug", in: "path", required: true, schema: { type: "string", pattern: "^[a-z0-9]+(?:[-_][a-z0-9]+)*$" } };
const categoryKeyParameter = { name: "key", in: "path", required: true, schema: { type: "string", pattern: "^[a-z0-9]+(?:[-_][a-z0-9]+)*$" }, description: "Category key, as returned in search results of type category." };
const pageParameters = [
  { name: "limit", in: "query", schema: { type: "integer", minimum: 1, maximum: 100, default: 25 } },
  { name: "cursor", in: "query", schema: { type: "string" }, description: "Opaque cursor from the previous page." },
];
const listResponses = (schema: string, description: string) => ({ "200": jsonResponse(ref(schema), description), "400": { $ref: "#/components/responses/BadRequest" }, "429": { $ref: "#/components/responses/RateLimited" }, "503": { $ref: "#/components/responses/Unavailable" } });
const detailResponses = (schema: string, description: string) => ({ "200": jsonResponse({ type: "object", properties: { data: ref(schema), meta: ref("Meta") }, required: ["data", "meta"] }, description), "400": { $ref: "#/components/responses/BadRequest" }, "404": { $ref: "#/components/responses/NotFound" }, "429": { $ref: "#/components/responses/RateLimited" }, "503": { $ref: "#/components/responses/Unavailable" } });
const localeParameter = { name: "locale", in: "query", schema: { type: "string", enum: [...PUBLIC_API_LOCALE_CODES], default: "en" }, description: "Language of the returned text, matched case-insensitively. Omitted means English on every host. A translated record carries a translation object with its review status. Other values return 400 unsupported_locale." };

export async function GET(request: Request) {
  const rateLimited = await enforceRateLimit(request, "publicContentApiRead");
  if (rateLimited) return applyPublicApiCors(rateLimited);

  const articleSections = ["identification", "classification", "dosage", "duration", "subjective_effects", "pharmacology", "interactions", "tolerance", "harm_potential", "legality"];
  const articleProperties = Object.fromEntries(articleSections.map((name) => [name, { type: "object", description: `Canonical ${name.replace(/_/g, " ")} article section`, additionalProperties: true }]));

  return NextResponse.json({
    openapi: "3.1.0",
    info: {
      title: "DoseWiki Public API",
      version: "1.5.0",
      description: "Read-only access to live public articles, subjective effects, experience reports, Effect Index articles, substance categories, reagent results, molecule depictions, effect and substance replication media, search, and the approved translation glossary. English by default; detail endpoints accept a locale for the translated mirrors, labelled with their translation status. Harm-reduction education only; not medical advice.",
      license: { name: "DoseWiki license and reuse terms", url: "https://dose.wiki/docs/license" },
    },
    servers: [{ url: "https://dose.wiki/api/v1" }],
    paths: {
      "/meta": { get: { summary: "Get API metadata", responses: { "200": jsonResponse({ type: "object" }, "API metadata") } } },
      "/substances": {
        get: {
          summary: "List public substances",
          parameters: [
            { name: "limit", in: "query", schema: { type: "integer", minimum: 1, maximum: 100, default: 25 } },
            { name: "cursor", in: "query", schema: { type: "string" }, description: "Opaque cursor from the previous page." },
          ],
          responses: { "200": jsonResponse(ref("SubstancePage"), "Substance previews"), "400": { $ref: "#/components/responses/BadRequest" }, "429": { $ref: "#/components/responses/RateLimited" }, "503": { $ref: "#/components/responses/Unavailable" } },
        },
      },
      "/substances/{slug}": {
        get: { summary: "Get a complete public substance article", parameters: [slugParameter, localeParameter], responses: { "200": jsonResponse({ type: "object", properties: { data: ref("SubstanceDetail"), meta: ref("Meta") }, required: ["data", "meta"] }, "Article plus normalized reagent and molecule resources"), "400": { $ref: "#/components/responses/BadRequest" }, "404": { $ref: "#/components/responses/NotFound" }, "429": { $ref: "#/components/responses/RateLimited" }, "503": { $ref: "#/components/responses/Unavailable" } } },
      },
      "/substances/{slug}/reagent-tests": {
        get: { summary: "Get normalized reagent-test results", parameters: [slugParameter], responses: { "200": jsonResponse({ type: "object", properties: { data: ref("ReagentTesting"), meta: ref("Meta") } }, "Authored or ProtestKit snapshot results"), "404": { $ref: "#/components/responses/NotFound" } } },
      },
      "/substances/{slug}/replications": {
        get: {
          summary: "List the canonical substance article replication collection",
          description: "The complete article showcase in canonical order, with public placement evidence and existing media rights. A known substance without media returns an empty 200; an unknown substance returns 404. No substance matching or curation is performed by this API.",
          parameters: [
            slugParameter,
            { name: "limit", in: "query", schema: { type: "integer", minimum: 1, maximum: 100, default: 25 } },
            { name: "cursor", in: "query", schema: { type: "string" }, description: "Opaque cursor bound to this substance and ordered collection revision. Return unchanged. Malformed, foreign, stale, or out-of-range cursors return 400 invalid_cursor; discard accumulated pages and restart without a cursor after a revision change." },
          ],
          responses: {
            "200": jsonResponse(ref("SubstanceReplicationPage"), "Canonical ordered collection, including an empty collection for a known substance"),
            "400": { $ref: "#/components/responses/BadRequest" },
            "404": { $ref: "#/components/responses/NotFound" },
            "429": { $ref: "#/components/responses/RateLimited" },
            "503": { $ref: "#/components/responses/Unavailable" },
          },
        },
      },
      "/replications": {
        get: { summary: "List public image, video, and audio replications", description: "Filters apply before pagination. Order is media rank first, then effect slug (unattached works first), curated within-effect position when available, and replication slug.", parameters: [
          { name: "limit", in: "query", schema: { type: "integer", minimum: 1, maximum: 100, default: 25 } },
          { name: "cursor", in: "query", schema: { type: "string" } },
          { name: "effect", in: "query", schema: { type: "string" } },
          { name: "type", in: "query", schema: { type: "string", enum: ["image", "video", "audio"] } },
        ], responses: { "200": jsonResponse({ type: "object", properties: { data: { type: "array", items: ref("Replication") }, pagination: ref("Pagination"), meta: ref("Meta") } }, "Public-safe replication media") } },
      },
      "/replications/{slug}": { get: { summary: "Get one replication", parameters: [slugParameter, localeParameter], responses: { "200": jsonResponse({ type: "object", properties: { data: ref("Replication"), meta: ref("Meta") } }, "Replication"), "400": { $ref: "#/components/responses/BadRequest" }, "404": { $ref: "#/components/responses/NotFound" } } } },
      "/search": {
        get: {
          summary: "Search public records",
          description: "Searches substances, effects, categories, reports, and contributors with the site index. In a mirror locale it also matches approved glossary renderings, accepted variants, and translated substance names, and resolves each to its canonical page.",
          parameters: [
            { name: "q", in: "query", required: true, schema: { type: "string", minLength: 1, maxLength: 120 } },
            { name: "limit", in: "query", schema: { type: "integer", minimum: 1, maximum: 50, default: 10 } },
            localeParameter,
          ],
          responses: { "200": jsonResponse({ type: "object", properties: { data: { type: "array", items: ref("SearchResult") }, meta: ref("Meta") }, required: ["data", "meta"] }, "Ranked matches"), "400": { $ref: "#/components/responses/BadRequest" }, "429": { $ref: "#/components/responses/RateLimited" }, "503": { $ref: "#/components/responses/Unavailable" } },
        },
      },
      "/glossary": {
        get: {
          summary: "Get or look up the approved translation glossary",
          description: "Approved rows only. Drafts, usage notes, references, and reviewer identities are never included. Filters apply before limit and offset; meta.total counts the matching rows. The same rows are available as Markdown at https://dose.wiki/glossary.md?locale={code} (same parameters) and as a download at https://dose.wiki/open-data/Glossary.json.",
          parameters: [
            { name: "locale", in: "query", schema: { type: "string" }, description: "One glossary language code, matched case-insensitively. A glossary language with no approved rows yet returns an empty list. Omitted returns every language. Other values return 400 unsupported_locale." },
            { name: "term", in: "query", schema: { type: "string", minLength: 1, maxLength: 160 }, description: "One English term or English alias, matched exactly and case-insensitively. Example: term=tolerance." },
            { name: "q", in: "query", schema: { type: "string", minLength: 1, maxLength: 160 }, description: "Case-insensitive substring of the English term, rendering, accepted variants, or English aliases." },
            { name: "kind", in: "query", schema: { type: "string" }, description: "One or more comma-separated kinds, for example effect-name or enum:dose-tier. meta.kinds lists the kinds present." },
            { name: "limit", in: "query", schema: { type: "integer", minimum: 1, maximum: 1000 }, description: "Maximum rows to return. Omitted returns every matching row." },
            { name: "offset", in: "query", schema: { type: "integer", minimum: 0, maximum: 1000000, default: 0 }, description: "Rows to skip; meta.next_offset gives the next page." },
          ],
          responses: { "200": jsonResponse({ type: "object", properties: { data: { type: "array", items: ref("GlossaryEntry") }, meta: ref("Meta") }, required: ["data", "meta"] }, "Glossary rows"), "400": { $ref: "#/components/responses/BadRequest" }, "503": { $ref: "#/components/responses/Unavailable" } },
        },
      },
      "/effects/{slug}/replications": { get: { summary: "List replications depicting an effect", description: "All publishable works with this exact owning effect_slug OR an explicit effect_tags assignment, deduplicated. No ancestor or descendant inference. The owning effect and complete public rights/source metadata are preserved; artist-gallery display exclusions do not apply.", parameters: [slugParameter], responses: { "200": jsonResponse({ type: "object", properties: { data: { type: "array", items: ref("Replication") }, meta: ref("Meta") } }, "Effect replications") } } },
      "/effects": { get: { summary: "List public subjective effects", parameters: pageParameters, responses: listResponses("EffectPage", "Effect previews") } },
      "/effects/{slug}": { get: { summary: "Get one subjective effect article", parameters: [slugParameter, localeParameter], responses: detailResponses("EffectDetail", "Effect article with its source markup") } },
      "/reports": { get: { summary: "List public experience reports", parameters: pageParameters, responses: listResponses("ReportPage", "Experience report previews") } },
      "/reports/{slug}": { get: { summary: "Get one experience report", parameters: [reportSlugParameter, localeParameter], responses: detailResponses("ReportDetail", "Experience report") } },
      "/articles/{slug}": { get: { summary: "Get one published Effect Index article", description: "Published articles only. Drafts and blog posts return 404.", parameters: [slugParameter, localeParameter], responses: detailResponses("ArticleDetail", "Effect Index article with its source markup") } },
      "/categories/{key}": { get: { summary: "Get one substance category", description: "Category and group names are interface strings: a locale translates them from the site catalog and sets meta.locale, but no translation object is returned.", parameters: [categoryKeyParameter, localeParameter], responses: detailResponses("CategoryDetail", "Category with its grouped substances") } },
      "/molecules/{slug}.svg": { get: { summary: "Get a molecule SVG", parameters: [slugParameter, { name: "scheme", in: "query", schema: { type: "string", enum: ["dosewiki", "effect-index", "effect-index-dark"], default: "dosewiki" } }], responses: { "200": { description: "Sandboxed SVG depiction", content: { "image/svg+xml": { schema: { type: "string" } } } }, "404": { $ref: "#/components/responses/NotFound" } } } },
      "/openapi.json": { get: { summary: "Get this OpenAPI document", responses: { "200": { description: "OpenAPI 3.1 document" } } } },
    },
    components: {
      schemas: {
        Meta: { type: "object", properties: { api_version: { type: "string", const: "v1" }, locale: { type: "string", description: "Present on translated responses." } }, required: ["api_version"], additionalProperties: true },
        AvailableLanguage: { type: "object", properties: { locale: { type: "string" }, url: { type: "string", format: "uri", description: "The record's page on that language's host." }, api_url: { type: ["string", "null"], format: "uri" } }, required: ["locale", "url", "api_url"] },
        AvailableLanguages: { type: "array", items: ref("AvailableLanguage"), description: "Every language the record is published in. Mirrors fall back to English per paragraph; use translation.segments for completeness." },
        Translation: {
          type: "object",
          description: "Present when a locale other than en was requested.",
          properties: {
            locale: { type: "string" },
            source_locale: { type: "string", const: "en" },
            status: { type: "string", enum: ["human_reviewed", "machine_translated", "untranslated"], description: "human_reviewed only when every paragraph has a current human approval for this language." },
            segments: { type: "object", properties: { total: { type: "integer" }, human_reviewed: { type: "integer" }, human_needs_recheck: { type: "integer" }, machine_translated: { type: "integer" }, untranslated: { type: "integer" } }, required: ["total", "human_reviewed", "human_needs_recheck", "machine_translated", "untranslated"] },
            reviewed_at: { type: ["string", "null"], format: "date-time", description: "Latest human approval on the record." },
            url: { type: "string", format: "uri" },
            english: { type: "object", properties: { url: { type: "string", format: "uri" }, api_url: { type: ["string", "null"], format: "uri" } }, required: ["url", "api_url"] },
          },
          required: ["locale", "source_locale", "status", "segments", "reviewed_at", "url", "english"],
        },
        SearchResult: { type: "object", properties: { type: { type: "string", enum: ["substance", "category", "effect", "report", "profile"] }, slug: { type: "string" }, label: { type: "string" }, aliases: { type: "array", items: { type: "string" } }, summary: { type: "string" }, url: { type: "string", format: "uri" }, api_url: { type: ["string", "null"], format: "uri" }, available_languages: ref("AvailableLanguages") }, required: ["type", "slug", "label", "aliases", "url", "api_url", "available_languages"] },
        GlossaryEntry: { type: "object", properties: { locale: { type: "string" }, term: { type: "string", description: "English term" }, kind: { type: "string" }, rendering: { type: "string", description: "Approved translation" }, variants: { type: "array", items: { type: "string" }, description: "Other accepted renderings" }, aliases: { type: "array", items: { type: "string" }, description: "Other English names for the same concept" }, provenance: { type: "string", enum: ["human_review", "legacy_unverified"] }, updated_at: { type: "string", format: "date-time" } }, required: ["locale", "term", "kind", "rendering", "variants", "aliases", "provenance", "updated_at"] },
        Pagination: { type: "object", properties: { limit: { type: "integer" }, next_cursor: { type: ["string", "null"] }, has_more: { type: "boolean" } }, required: ["limit", "next_cursor", "has_more"] },
        SubstanceReplicationAssociation: {
          type: "object",
          description: "Publisher-known placement evidence, not a claim that the media documents this drug's effects. Private curation lists, exclusions, and notes are never exposed.",
          properties: {
            substance_slug: { type: "string", description: "The substance whose collection is being read." },
            basis: { type: "string", enum: ["specific_drug", "drug_class", "visual_disconnection", "curated", "unknown"], description: "specific_drug: standalone title-drug association; drug_class: an allowed general dissociative/deliriant class rule; visual_disconnection: the canonical dissociative still-image fallback; curated: editorial placement without a more specific known basis; unknown: no recognized publisher provenance. Curated ordering alone does not change a work's basis." },
            effect_slug: { type: "string", description: "Owning effect recorded in the placement evidence, when known." },
            drug_class: { type: "string", enum: ["dissociatives", "deliriants"], description: "The permitted class recorded in the placement evidence, when known." },
          },
          required: ["substance_slug", "basis"],
          additionalProperties: false,
        },
        SubstanceReplication: {
          allOf: [ref("Replication"), { type: "object", properties: { association: ref("SubstanceReplicationAssociation") }, required: ["association"] }],
        },
        SubstanceReplicationPage: {
          type: "object",
          properties: {
            data: { type: "array", items: ref("SubstanceReplication"), description: "Canonical article showcase order. Key works by slug, not storage URL or order_index; preserve artist credit and rights." },
            pagination: ref("Pagination"),
            meta: {
              allOf: [ref("Meta"), {
                type: "object",
                properties: {
                  total: { type: "integer", minimum: 0 },
                  substance_slug: { type: "string" },
                  collection_label: { type: "string" },
                  collection_revision: { type: "string", pattern: "^[a-f0-9]{64}$", description: "Revision of ordered work identities and public association context, not a media-byte version or an ETag. Rotating storage URLs do not invalidate traversal." },
                },
                required: ["total", "substance_slug", "collection_label", "collection_revision"],
              }],
            },
          },
          required: ["data", "pagination", "meta"],
        },
        SubstancePreview: { type: "object", properties: { slug: { type: "string" }, title: { type: "string" }, summary: { type: "string" }, priority: { type: ["string", "null"] }, categories: { type: "array", items: { type: "string" } }, url: { type: "string", format: "uri" }, available_languages: ref("AvailableLanguages") }, required: ["slug", "title", "summary", "categories", "url", "available_languages"] },
        SubstancePage: { type: "object", properties: { data: { type: "array", items: ref("SubstancePreview") }, pagination: ref("Pagination"), meta: ref("Meta") }, required: ["data", "pagination", "meta"] },
        SubstanceDetail: { type: "object", properties: { slug: { type: "string" }, title: { type: "string" }, summary: { type: "string" }, ...articleProperties, comparisons: { type: "array", items: { type: "object" } }, reagent_testing: { type: "object", additionalProperties: { type: "string" } }, reagent_testing_normalized: ref("ReagentTesting"), history_culture: { type: ["object", "null"] }, references: { type: "array", items: { type: "object", additionalProperties: true } }, source_citations: { type: ["array", "null"], items: { type: "object", additionalProperties: true } }, citations: { type: "array", items: { type: "object", additionalProperties: true } }, molecule: ref("MoleculeResource"), expert_reviewed: { type: "boolean", description: "True when the latest editorial review is signed off, including a sign-off that predates later edits. Read review_state to tell a current review from a stale one." }, review_state: { type: "string", enum: ["needed", "in_progress", "completed", "stale"], description: "completed means the sign-off covers the current published revision; stale means the article or its molecule changed after the sign-off." }, reviewed_revision: { type: "string", description: "The published revision the sign-off covered, present when a signed-off review recorded one." }, url: { type: "string", format: "uri" }, available_languages: ref("AvailableLanguages"), translation: ref("Translation") }, required: ["slug", "title", "summary", ...articleSections, "references", "citations", "molecule", "url", "available_languages"], additionalProperties: true },
        ReagentTesting: { type: "object", properties: { source: { type: "string", enum: ["authored", "protestkit_snapshot", "none"] }, substance: { type: ["object", "null"] }, results: { type: "array", items: { type: "object", properties: { reagent: { type: "string" }, label: { type: "string" }, description: { type: "string" }, hint: { type: "string" }, isReacting: { type: "boolean" }, colors: { type: "array", items: { type: "object" } } }, required: ["reagent", "description"] } } }, required: ["source", "results"] },
        MoleculeResource: { type: "object", properties: { chemical_identifiers: { type: "object" }, schemes: { type: "object", properties: { dosewiki: ref("Link"), "effect-index": ref("Link"), "effect-index-dark": ref("Link") }, required: ["dosewiki", "effect-index", "effect-index-dark"] } }, required: ["chemical_identifiers", "schemes"] },
        Link: { type: "object", properties: { url: { type: "string" } }, required: ["url"] },
        Replication: { type: "object", properties: { slug: { type: "string" }, title: { type: "string" }, artist: { type: "string" }, artist_url: { type: "string", format: "uri" }, type: { type: "string", enum: ["image", "video", "audio"] }, effect_slug: { type: "string", description: "Owning effect identity, when recorded; not necessarily the requested collection." }, effect_tags: { type: "array", items: { type: "string" }, description: "Explicit additional depicted-effect identities. Not ancestors or inferred related effects. Always present, empty when no additional assignments are recorded." }, url: { type: "string", format: "uri" }, thumbnail_url: { type: "string", format: "uri" }, preview_url: { type: "string", format: "uri" }, motion_url: { type: "string", format: "uri" }, motion_poster_url: { type: "string", format: "uri" }, width: { type: "number" }, height: { type: "number" }, format: { type: "string" }, file_size: { type: "number" }, duration: { type: "number" }, has_audio: { type: "boolean" }, order_index: { type: "integer" }, rights: { type: "object", properties: { status: { type: "string" }, license_name: { type: "string" }, license_url: { type: "string" }, credit_line: { type: "string" }, source_url: { type: "string" }, rightsholder: { type: "string" } }, required: ["status"] }, available_languages: ref("AvailableLanguages"), translation: ref("Translation") }, required: ["slug", "title", "artist", "type", "effect_tags", "url", "format", "rights", "available_languages"] },
        RecordLinks: { type: "object", properties: { url: { type: "string", format: "uri", description: "English page." }, api_url: { type: "string", format: "uri", description: "English API record." }, available_languages: ref("AvailableLanguages") }, required: ["url", "api_url", "available_languages"] },
        EffectPreview: { allOf: [ref("RecordLinks"), { type: "object", properties: { slug: { type: "string" }, name: { type: "string" }, summary: { type: "string" }, tags: { type: "array", items: { type: "string" } }, featured: { type: "boolean" } }, required: ["slug", "name", "summary", "tags", "featured"] }] },
        EffectPage: { type: "object", properties: { data: { type: "array", items: ref("EffectPreview") }, pagination: ref("Pagination"), meta: ref("Meta") }, required: ["data", "pagination", "meta"] },
        EffectDetail: { allOf: [ref("EffectPreview"), { type: "object", description: "Fields ending in _raw are DoseWiki VCode source markup.", properties: { description_raw: { type: "string" }, long_summary_raw: { type: "string" }, analysis_raw: { type: "string" }, style_variations_raw: { type: "string" }, personal_commentary_raw: { type: "string" }, see_also: { type: "array", items: { type: "object", properties: { location: { type: "string" }, title: { type: "string" } }, required: ["location", "title"] } }, external_links: { type: "array", items: { type: "object", properties: { url: { type: "string" }, title: { type: "string" } }, required: ["url", "title"] } }, subarticles: { type: "array", items: { type: "object", properties: { id: { type: "string" }, title: { type: "string" } }, required: ["id", "title"] } }, contributors: { type: "array", items: { type: "string" } }, citations: { type: "array", items: ref("Citation") }, replications_api_url: { type: "string", format: "uri" }, translation: ref("Translation") }, required: ["description_raw", "see_also", "external_links", "subarticles", "contributors", "citations", "replications_api_url"] }] },
        Citation: { type: "object", properties: { url: { type: "string" }, text: { type: "string" }, from: { type: "string" } }, required: ["url", "text"] },
        ReportSubstance: { type: "object", properties: { name: { type: "string" }, dose: { type: "string" }, roa: { type: "string", description: "Route of administration" } }, required: ["name"] },
        ReportPreview: { allOf: [ref("RecordLinks"), { type: "object", properties: { slug: { type: "string" }, title: { type: "string" }, author: { type: "string" }, author_profile_key: { type: "string" }, featured: { type: "boolean" }, substances: { type: "array", items: ref("ReportSubstance") }, summary: { type: "string", description: "Excerpt of the introduction." }, published_at: { type: "string" } }, required: ["slug", "title", "author", "featured", "substances", "summary"] }] },
        ReportPage: { type: "object", properties: { data: { type: "array", items: ref("ReportPreview") }, pagination: ref("Pagination"), meta: ref("Meta") }, required: ["data", "pagination", "meta"] },
        ReportTimelineEntry: { type: "object", properties: { time: { type: "string" }, description: { type: "string" } }, required: ["description"] },
        ReportDetail: { allOf: [ref("RecordLinks"), { type: "object", description: "Editorial attribution review fields are never included.", properties: { slug: { type: "string" }, title: { type: "string" }, featured: { type: "boolean" }, subject: { type: "object", properties: { name: { type: "string" }, profile_key: { type: "string" }, avatar_url: { type: "string" }, trip_date: { type: "string" }, age: { type: "string" }, gender: { type: "string" }, height: { type: "string" }, weight: { type: "string" }, medications: { type: "string" }, setting: { type: "string" }, pdf_url: { type: "string" } }, required: ["name"] }, substances: { type: "array", items: ref("ReportSubstance") }, introduction: { type: "string" }, onset: { type: "array", items: ref("ReportTimelineEntry") }, peak: { type: "array", items: ref("ReportTimelineEntry") }, offset: { type: "array", items: ref("ReportTimelineEntry") }, conclusion: { type: "string" }, tags: { type: "array", items: { type: "string" } }, license: { type: "string", enum: ["author-retained", "public-domain"] }, translation: ref("Translation") }, required: ["slug", "title", "featured", "subject", "substances", "onset", "peak", "offset", "tags", "license"] }] },
        ArticleDetail: { allOf: [ref("RecordLinks"), { type: "object", properties: { slug: { type: "string" }, title: { type: "string" }, tags: { type: "array", items: { type: "string" } }, featured: { type: "boolean" }, short_description: { type: "string" }, teaser: { type: "string" }, publication_date: { type: "string" }, cover_image_url: { type: "string" }, authors: { type: "array", items: { type: "string" } }, author_profile_keys: { type: "array", items: { type: "string" } }, body_format: { type: "string", enum: ["vcode", "markdown"] }, body_raw: { type: "string" }, citations: { type: "array", items: ref("Citation") }, translation: ref("Translation") }, required: ["slug", "title", "tags", "featured", "authors", "author_profile_keys", "body_format", "body_raw", "citations"] }] },
        CategoryDetail: { allOf: [ref("RecordLinks"), { type: "object", properties: { key: { type: "string" }, name: { type: "string" }, classification: { type: "string", enum: ["chemical", "psychoactive"] }, total: { type: "integer" }, groups: { type: "array", items: { type: "object", properties: { name: { type: "string" }, substances: { type: "array", items: { type: "object", properties: { slug: { type: "string" }, name: { type: "string" }, alias: { type: "string" }, url: { type: "string", format: "uri" }, api_url: { type: "string", format: "uri" } }, required: ["slug", "name", "url", "api_url"] } } }, required: ["name", "substances"] } } }, required: ["key", "name", "total", "groups"] }] },
        Error: { type: "object", properties: { error: { type: "object", properties: { code: { type: "string" }, message: { type: "string" }, supported_locales: { type: "array", items: { type: "string" }, description: "Present on unsupported_locale." } }, required: ["code", "message"] }, meta: ref("Meta") }, required: ["error", "meta"] },
      },
      responses: {
        BadRequest: jsonResponse(ref("Error"), "Invalid request"), NotFound: jsonResponse(ref("Error"), "Not found. Any path under /api/v1 that no endpoint matches also returns this not_found error, for every method."), RateLimited: { description: "Rate limit exceeded. The body is the standard error with code rate_limited.", headers: { "Retry-After": { description: "Seconds until the window resets", schema: { type: "integer" } }, RateLimit: { description: "Remaining quota and reset, per the IETF RateLimit header fields draft", schema: { type: "string" } }, "RateLimit-Policy": { description: "Quota and window of the applied policy", schema: { type: "string" } } }, content: { "application/json": { schema: ref("Error") } } }, Unavailable: jsonResponse(ref("Error"), "Temporarily unavailable"),
      },
    },
  }, { headers: getPublicApiResponseHeaders() });
}
