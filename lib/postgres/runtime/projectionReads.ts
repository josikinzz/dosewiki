import type { CitationQueueSummary } from "../../../server/lib/citationQueueFilter";
import type { Doc, TableNames } from "./dataModel";
import { tableColumns } from "../schema.generated";
import type { Doc as StoredDocument } from "./dbRows";
import type { FeedbackQueuePageOptions, FeedbackQueueStatusCounts, FeedbackQueueTable } from "./feedbackQueuePage";

type Column<Table extends TableNames> = keyof Doc<Table>;
type ProjectedRow<Table extends TableNames, Columns extends readonly Column<Table>[]> = Pick<Doc<Table>, Columns[number]>;
type SubstanceColumn = Column<"substanceIndex">;
type SubstanceRow<Columns extends readonly SubstanceColumn[]> = ProjectedRow<"substanceIndex", Columns>;
type MoleculeOverrideColumn = Column<"moleculeOverrides">;

export const aboutAggregateSubstanceColumns = [
  "_id", "_creationTime", "id", "title", "slug", "priority",
  "index_categories", "identification", "classification", "pharmacology",
] as const satisfies readonly SubstanceColumn[];

export const publicSubstanceMechanismColumns = [
  "_id", "_creationTime", "title", "slug", "priority",
  "index_categories", "identification", "pharmacology",
] as const satisfies readonly SubstanceColumn[];

export const publicSubstanceLookupColumns = ["title", "slug", "priority"] as const satisfies readonly SubstanceColumn[];

export const publicSubstancePreviewColumns = [
  "title", "slug", "summary", "priority", "index_categories",
] as const satisfies readonly SubstanceColumn[];

export const publicSubstanceSlugColumns = ["title", "slug"] as const satisfies readonly SubstanceColumn[];

export const publicSubstanceSlugCandidateColumns = [
  "_id", "_creationTime", "title", "slug",
] as const satisfies readonly SubstanceColumn[];

export const publicSubstanceEffectMembershipColumns = [
  "_id", "_creationTime", "id", "title", "slug", "priority",
  "index_categories", "identification", "classification", "subjective_effects",
] as const satisfies readonly SubstanceColumn[];

export const publicSubstanceTaxonomyColumns = [
  "_id", "_creationTime", "id", "title", "slug", "priority",
  "index_categories", "identification", "classification",
] as const satisfies readonly SubstanceColumn[];

export type ColumnProjection<Table extends TableNames, Columns extends Column<Table> & string = Column<Table> & string> = {
  readonly columns: readonly Columns[];
  readonly expressions?: Partial<Record<Columns, string>>;
};

export const publicSubstanceLibraryInputColumns = [
  "_id", "_creationTime", "id", "title", "slug", "priority",
  "index_categories", "identification", "classification", "summary",
  "subjective_effects", "pharmacology", "interactions", "reagent_testing",
] as const satisfies readonly SubstanceColumn[];

export const publicSubstanceLibraryInputNarrowedColumns = [
  "harm_potential", "editorial_review", "references",
  "dosage", "duration", "tolerance", "source_citations", "citations",
] as const satisfies readonly SubstanceColumn[];

export const editorialReviewStatusExpression = `CASE WHEN jsonb_typeof("editorial_review") = 'object'
  THEN jsonb_build_object('status', "editorial_review"->'status')
  ELSE "editorial_review" END`;

const publicReferencesExpression = `CASE WHEN jsonb_typeof("references") = 'array'
  THEN (SELECT COALESCE(jsonb_agg(CASE WHEN jsonb_typeof(reference.value) = 'object'
      THEN reference.value - 'metadataProvenance'
      ELSE reference.value END ORDER BY reference.position), '[]'::jsonb)
    FROM jsonb_array_elements("references") WITH ORDINALITY AS reference(value, position))
  ELSE "references" END`;

export const publicSubstanceArticleProjection = {
  columns: Object.keys(tableColumns.substanceIndex) as Array<Column<"substanceIndex"> & string>,
  expressions: {
    editorial_review: editorialReviewStatusExpression,
    references: publicReferencesExpression,
  },
} as const satisfies ColumnProjection<"substanceIndex">;

// One signed-off article: the sign-off is compared with a hash of the stored
// references, so those come whole and projectPublicArticle strips them after.
export const publicSubstanceArticleReviewProjection = {
  columns: publicSubstanceArticleProjection.columns,
  expressions: {
    editorial_review: `CASE WHEN jsonb_typeof("editorial_review") = 'object'
  THEN jsonb_build_object('status', "editorial_review"->'status', 'reviewed_revision', "editorial_review"->'reviewed_revision')
  ELSE "editorial_review" END`,
    references: `CASE WHEN "editorial_review"->>'status' = 'completed' THEN "references"
  ELSE ${publicReferencesExpression} END`,
  },
} as const satisfies ColumnProjection<"substanceIndex">;

export const publicSubstanceGalleryTargetProjection = {
  columns: ["_id", "_creationTime", "slug", "classification"],
} as const satisfies ColumnProjection<"substanceIndex">;

export const publicSubstanceReagentTestingProjection = {
  columns: ["_id", "_creationTime", "slug", "title", "identification", "reagent_testing"],
} as const satisfies ColumnProjection<"substanceIndex">;

export const warningBannerTargetProjection = {
  columns: ["_id", "_creationTime", "slug", "title", "index_categories", "classification"],
} as const satisfies ColumnProjection<"substanceIndex">;

export const tagRegistryPharmacologyExpression = `CASE WHEN jsonb_typeof("pharmacology") = 'object'
  THEN (SELECT COALESCE(jsonb_object_agg(entry.key, "pharmacology"->entry.key), '{}'::jsonb)
    FROM unnest(ARRAY['binding_sites', 'receptor_profile', 'mechanism_of_action', 'receptor_binding']) AS entry(key)
    WHERE "pharmacology" ? entry.key)
  ELSE "pharmacology" END`;

export const tagRegistrySubstanceProjection = {
  columns: [
    "_id", "_creationTime", "id", "slug", "title",
    "identification", "index_categories", "classification", "pharmacology",
  ],
  expressions: {
    pharmacology: tagRegistryPharmacologyExpression,
  },
} as const satisfies ColumnProjection<"substanceIndex">;

export const substanceGalleryCurationTargetColumns = [
  "_id", "_creationTime", "slug", "title", "classification",
] as const satisfies readonly SubstanceColumn[];

export const substanceGalleryCurationTargetProjection = {
  columns: substanceGalleryCurationTargetColumns,
} as const satisfies ColumnProjection<"substanceIndex">;

export const curationDetailReplicationProjection = {
  columns: [
    "_id", "_creationTime", "slug", "title", "artist", "type", "role",
    "effect_slug", "effect_tags", "title_drugs", "title_class_mentions",
    "showcase_excluded", "replication_status", "publication_state",
    "credit_line", "rights_status", "format",
    "storage_id", "thumbnail_storage_id", "r2_key", "thumbnail_r2_key", "url", "thumbnail_url",
  ],
} as const satisfies ColumnProjection<"replications">;

export const subjectiveEffectNameProjection = {
  columns: ["_id", "_creationTime", "slug", "name"],
} as const satisfies ColumnProjection<"subjectiveEffects">;

export const moleculeOverrideMetadataProjection = {
  columns: ["_id", "_creationTime", "slug", "updatedAt", "source"],
} as const satisfies ColumnProjection<"moleculeOverrides">;

export const publicGalleryPageProjection = {
  columns: [
    "_id", "_creationTime", "slug", "title", "artist", "artist_url", "role",
    "publication_state", "replication_status", "type", "format", "effect_slug",
    "effect_tags", "viewing_mode_tags", "title_drugs", "drug_classes", "content_family",
    "storage_id", "thumbnail_storage_id", "preview_storage_id", "motion_storage_id",
    "motion_poster_storage_id", "r2_key", "thumbnail_r2_key", "preview_r2_key",
    "motion_r2_key", "motion_poster_r2_key", "url", "thumbnail_url",
    "width", "height", "duration", "has_audio", "created_at", "date_info",
  ],
} as const satisfies ColumnProjection<"replications">;

export const publicMatchableReplicationProjection = {
  columns: [
    "_id", "_creationTime", "slug", "title", "type", "role", "effect_slug", "title_drugs",
    "title_class_mentions", "showcase_excluded", "replication_status", "publication_state",
  ],
} as const satisfies ColumnProjection<"replications">;

export const replicationArtistProjection = {
  columns: ["_id", "_creationTime", "artist"],
} as const satisfies ColumnProjection<"replications">;

export const changeProposalSummaryProjection = {
  columns: [
    "_id", "_creationTime", "proposedBy", "createdAt", "updatedAt", "status", "targets", "payload",
    "summary", "revisionOf", "reviewedBy", "reviewedAt", "reviewNotes", "comments", "appliedAt", "conflictReason",
  ],
  expressions: { payload: `jsonb_build_object('feedbackRef', "payload"->'feedbackRef')` },
} as const satisfies ColumnProjection<"changeProposals">;

export const publicSubstanceCoverageColumns = [
  "_id", "_creationTime", "title", "slug", "priority", "index_categories",
  "dosage", "duration", "subjective_effects", "pharmacology", "interactions",
  "tolerance", "harm_potential", "history_culture", "legality",
  "references", "source_citations", "citations", "editorial_review",
] as const satisfies readonly SubstanceColumn[];

// Coverage only asks whether an article has references, and they are most of
// the row. The size check answers that without loading the stored list; a value
// this small may be empty, so it is returned as it is.
export const publicSubstanceCoverageProjection = {
  columns: publicSubstanceCoverageColumns,
  expressions: {
    references: `CASE WHEN pg_column_size("references") > 64 THEN '[{}]'::jsonb ELSE "references" END`,
  },
} as const satisfies ColumnProjection<"substanceIndex">;

export const moleculePickerColumns = [
  "_id", "_creationTime", "slug", "title", "priority", "index_categories", "classification",
] as const satisfies readonly SubstanceColumn[];

export const moleculeSourceColumns = [
  "_id", "_creationTime", "slug", "title", "identification",
] as const satisfies readonly SubstanceColumn[];

export const moleculeEditSourceColumns = [
  "_id", "_creationTime", "slug", "molblock", "boldBonds", "source", "updatedAt",
] as const satisfies readonly MoleculeOverrideColumn[];

export const editorLibraryColumns = [
  "_id", "_creationTime", "id", "slug", "title", "priority", "index_categories",
  "identification", "classification", "pharmacology", "subjective_effects", "editorial_review",
] as const satisfies readonly SubstanceColumn[];

export const publicEffectProjectionColumns = {
  preview: ["_id", "_creationTime", "slug", "name", "tags", "featured", "summary"],
  index: ["_id", "_creationTime", "slug", "name", "tags", "featured"],
  summary: ["_id", "_creationTime", "slug", "name", "long_summary_raw", "long_summary_ast", "citations", "subarticles"],
  showcase: ["_id", "_creationTime", "slug", "name", "gallery_order"],
  slugs: ["_id", "_creationTime", "slug", "name"],
  audio: ["_id", "_creationTime", "slug", "name", "audio_replications"],
  credits: ["_id", "_creationTime", "slug", "name", "contributors"],
} as const satisfies Record<string, readonly Column<"subjectiveEffects">[]>;

export const publicContributorIdentityColumns = [
  "_id", "_creationTime", "key", "displayName", "aliases", "avatarUrl", "avatarR2Key",
  "avatarStorageId", "exclude_from_gallery", "approved_replicator", "archival",
] as const satisfies readonly Column<"contributorProfiles">[];

export const publicTripReportPreviewColumns = [
  "_id", "_creationTime", "slug", "title", "featured", "subject",
  "substances", "attribution_review",
] as const satisfies readonly Column<"tripReports">[];

export const publicTripReportContributorColumns = [
  "_id", "_creationTime", "slug", "title", "featured", "subject", "substances", "introduction",
  "onset", "peak", "offset", "conclusion", "tags", "license", "attribution_review",
] as const satisfies readonly Column<"tripReports">[];

export const publicGalleryMembershipColumns = [
  "_id", "_creationTime", "slug", "title", "artist", "artist_url",
  "type", "format", "effect_slug", "effect_tags", "viewing_mode_tags",
  "title_drugs", "drug_classes", "content_family", "storage_id", "r2_key",
  "url", "has_audio", "created_at", "date_info", "role",
  "publication_state", "replication_status",
] as const satisfies readonly Column<"replications">[];

export const publicTranslationReplicationColumns = [
  "slug", "title",
] as const satisfies readonly Column<"replications">[];

export const publishedArticleIndexColumns = [
  "slug", "title", "tags", "publication_status", "featured", "shortDescription",
  "publicationDate", "kind", "bodyFormat", "authors", "authorProfileKeys",
] as const satisfies readonly Column<"effectIndexArticles">[];

export const publishedBlogIndexColumns = [
  "slug", "title", "publication_status", "publicationDate", "kind", "teaser", "coverImageUrl",
] as const satisfies readonly Column<"effectIndexArticles">[];

export const publicGlossaryUsageArticleColumns = [
  "_id", "_creationTime", "slug", "title", "tags", "publication_status", "kind", "shortDescription", "body_raw",
] as const satisfies readonly Column<"effectIndexArticles">[];

export const publicAudioReplicationColumns = [
  "_id", "_creationTime", "slug", "title", "artist", "artist_url",
  "role", "publication_state", "replication_status", "type", "format",
  "effect_slug", "effect_tags", "storage_id", "r2_key", "url",
  "duration", "has_audio", "created_at",
] as const satisfies readonly Column<"replications">[];

export const publicPlaylistCandidateColumns = [
  "_id", "_creationTime", "slug", "title", "artist", "type", "role",
  "publication_state", "replication_status", "showcase_excluded",
  "title_drugs", "title_class_mentions", "effect_slug", "duration",
  "created_at", "storage_id", "thumbnail_storage_id", "r2_key",
  "thumbnail_r2_key", "url", "thumbnail_url",
] as const satisfies readonly Column<"replications">[];

export const publicSitemapReplicationColumns = [
  "_id", "_creationTime", "slug", "title", "artist", "effect_slug",
  "created_at", "storage_id", "r2_key", "url",
] as const satisfies readonly Column<"replications">[];

export const publicEffectShowcaseReplicationColumns = [
  "_id", "_creationTime", "slug", "title", "artist", "artist_url",
  "role", "publication_state", "replication_status", "type", "format",
  "effect_slug", "effect_tags", "viewing_mode", "viewing_mode_tags",
  "content_family", "content_tags", "storage_id", "thumbnail_storage_id",
  "preview_storage_id", "motion_storage_id", "motion_poster_storage_id",
  "r2_key", "thumbnail_r2_key", "preview_r2_key", "motion_r2_key",
  "motion_poster_r2_key", "url", "thumbnail_url", "width", "height",
  "duration", "has_audio", "created_at",
] as const satisfies readonly Column<"replications">[];

export type AboutAggregateSubstanceRow = SubstanceRow<typeof aboutAggregateSubstanceColumns>;
export type PublicSubstanceMechanismRow = SubstanceRow<typeof publicSubstanceMechanismColumns>;
export type PublicSubstanceLookupRow = SubstanceRow<typeof publicSubstanceLookupColumns>;
export type PublicSubstancePreviewRow = SubstanceRow<typeof publicSubstancePreviewColumns>;
export type PublicSubstanceSlugRow = SubstanceRow<typeof publicSubstanceSlugColumns>;
export type PublicSubstanceSlugCandidateRow = SubstanceRow<typeof publicSubstanceSlugCandidateColumns>;
export type PublicSubstanceEffectMembershipRow = SubstanceRow<typeof publicSubstanceEffectMembershipColumns>;
export type PublicSubstanceTaxonomyRow = SubstanceRow<typeof publicSubstanceTaxonomyColumns>;
export type PublicSubstancePreviewOffsetPage = { rows: PublicSubstancePreviewRow[]; total: number };
export type PublicSubstanceLibraryInputRow = SubstanceRow<
  typeof publicSubstanceLibraryInputColumns | typeof publicSubstanceLibraryInputNarrowedColumns
>;
export type PublicSubstanceCoverageRow = SubstanceRow<typeof publicSubstanceCoverageColumns>;
export type MoleculePickerRow = SubstanceRow<typeof moleculePickerColumns>;
export type MoleculeSourceRow = SubstanceRow<typeof moleculeSourceColumns>;
export type MoleculeEditSourceRow = ProjectedRow<"moleculeOverrides", typeof moleculeEditSourceColumns>;
export type ChangeProposalSummaryRow = ProjectedRow<"changeProposals", typeof changeProposalSummaryProjection.columns>;
export type EditorLibraryArticleRow = SubstanceRow<typeof editorLibraryColumns>;
export type SubstanceGalleryCurationTargetRow = SubstanceRow<typeof substanceGalleryCurationTargetColumns>;
export type PublicEffectProjection = keyof typeof publicEffectProjectionColumns;
export type PublicEffectProjectionRow<Projection extends PublicEffectProjection> =
  ProjectedRow<"subjectiveEffects", (typeof publicEffectProjectionColumns)[Projection]>;
export type PublicEffectGalleryPositionRow = { effect_slug: string; slug: string; position: number };
export type PublicContributorIdentityRow = ProjectedRow<"contributorProfiles", typeof publicContributorIdentityColumns>;
export type PublicTripReportPreviewRow = ProjectedRow<"tripReports", typeof publicTripReportPreviewColumns>;
export type PublicTripReportBrowseRow = PublicTripReportPreviewRow & { excerpt_source: string | null };
export type PublicTripReportContributorRow = ProjectedRow<"tripReports", typeof publicTripReportContributorColumns>;
export type PublicGalleryMembershipRow = ProjectedRow<"replications", typeof publicGalleryMembershipColumns>;
export type PublicArtistCreditSummaryRow = {
  artist: string;
  artist_url?: string;
  has_artist_page: boolean;
};
export type PublicGlossaryUsageArticleRow = ProjectedRow<"effectIndexArticles", typeof publicGlossaryUsageArticleColumns>;
export type PublicTranslationReplicationRow = ProjectedRow<"replications", typeof publicTranslationReplicationColumns>;
export type PublicArtistCreditRow = ProjectedRow<"replications", typeof publicArtistCreditColumns>;
export type PublicAudioReplicationRow = ProjectedRow<"replications", typeof publicAudioReplicationColumns>;
export type PublicPlaylistCandidateRow = ProjectedRow<"replications", typeof publicPlaylistCandidateColumns>;
export type PublicSitemapReplicationRow = ProjectedRow<"replications", typeof publicSitemapReplicationColumns>;
export type PublicEffectShowcaseReplicationRow = ProjectedRow<"replications", typeof publicEffectShowcaseReplicationColumns>;
export type PublicGalleryPageRow = ProjectedRow<"replications", typeof publicGalleryPageProjection.columns>;
export type PublicArtistTaxonomyRow = { key: string; primary_type: unknown; artist_type_tags: unknown };
export type PublishedArticleIndexRow = ProjectedRow<"effectIndexArticles", typeof publishedArticleIndexColumns> & {
  description_source: string | null;
  readMinutes: number | null;
};
export type PublishedBlogIndexRow = ProjectedRow<"effectIndexArticles", typeof publishedBlogIndexColumns> & {
  excerpt_source: string | null;
};

export type PublicOverviewCounts = {
  substanceCount: number;
  effectCount: number;
  reportCount: number;
  replicationCount: number;
  aboutConfigured: boolean;
  psychoactiveCategoryCount: number;
};

export type PublicSubstancePage<Row> = {
  rows: Row[];
  cursor: string;
  isDone: boolean;
};

export type MoleculePickerPage = {
  page: Array<{ article: MoleculePickerRow; hasOverride: boolean }>;
  continueCursor: string;
  isDone: boolean;
};

export type EditorLibraryPage = {
  page: Array<{ article: EditorLibraryArticleRow; referenceCount: number }>;
  continueCursor: string;
  isDone: boolean;
};

export type SubstanceGalleryCurationCandidatePage = {
  page: Array<{
    article: SubstanceGalleryCurationTargetRow;
    curated: boolean;
    curated_count: number;
    removed_count: number;
  }>;
  continueCursor: string;
  isDone: boolean;
};

export type PublicEffectReplicationPage = {
  page: PublicGalleryPageRow[];
  continueCursor: string;
  isDone: boolean;
};

export type ReviewRecommendationRow = {
  slug: string;
  title: string;
  status: string | null;
  reviewedRevision: string | null;
  recommendation: unknown;
};

export type CitationEvidenceReviewRow = Record<string, unknown> & {
  section?: string;
  claimKey?: string;
  fieldPath?: string;
};

export type ReplicationPlaylistSummaryRow = {
  key: string;
  title: string;
  work_count: number;
  updated_at: string;
  updated_by: string | null;
  owner_email: string | null;
};

export interface SubstanceProjectionReads {
  getAboutAggregateSubstanceRows(): Promise<AboutAggregateSubstanceRow[]>;
  getPublicAboutPreviewRows(limit: number): Promise<Doc<"substanceIndex">[]>;
  getPublicSubstanceMechanismRows(): Promise<PublicSubstanceMechanismRow[]>;
  getPublicSubstanceTaxonomyRows(): Promise<PublicSubstanceTaxonomyRow[]>;
  getPublicSubstanceLookupPage(cursor: string | undefined, limit: number): Promise<PublicSubstancePage<PublicSubstanceLookupRow>>;
  getPublicSubstancePreviewsPage(cursor: string | undefined, limit: number): Promise<PublicSubstancePage<PublicSubstancePreviewRow>>;
  getPublicSubstancePreviewsOffsetPage(offset: number, limit: number): Promise<PublicSubstancePreviewOffsetPage>;
  getPublicGlossaryUsageSubstanceRows(stems?: readonly string[]): Promise<Doc<"substanceIndex">[]>;
  getPublicSubstanceSlugsPage(cursor: string | undefined, limit: number): Promise<PublicSubstancePage<PublicSubstanceSlugRow>>;
  getPublicSubstanceSlugsByCandidates(candidates: readonly string[]): Promise<PublicSubstanceSlugCandidateRow[]>;
  getPublicSubstanceEffectMembershipPage(
    cursor: string | undefined,
    limit: number,
  ): Promise<PublicSubstancePage<PublicSubstanceEffectMembershipRow>>;
  getPublicSubstanceLibraryInputPage(
    cursor: string | undefined,
    limit: number,
  ): Promise<PublicSubstancePage<PublicSubstanceLibraryInputRow>>;
  getPublicSubstanceCoveragePage(cursor: string | undefined, limit: number): Promise<PublicSubstancePage<PublicSubstanceCoverageRow>>;
}

export interface PublicProjectionReads extends SubstanceProjectionReads {
  getPublicCopyBlocksByKeys(keys: readonly string[]): Promise<Doc<"copyBlocks">[]>;
  getPublicOverviewCounts(): Promise<PublicOverviewCounts>;
  getPublicArtistTaxonomyByKeys(keys: readonly string[]): Promise<PublicArtistTaxonomyRow[]>;
  getPublicContributorIdentities(lookupKeys?: readonly string[]): Promise<PublicContributorIdentityRow[]>;
  getPublicEffectProjection<Projection extends PublicEffectProjection>(
    projection: Projection,
    slugs?: readonly string[],
  ): Promise<PublicEffectProjectionRow<Projection>[]>;
  getPublicEffectCreditsByNames(names: readonly string[]): Promise<PublicEffectProjectionRow<"credits">[]>;
  getPublicEffectGalleryPositions(effectSlugs: readonly string[], slugs: readonly string[]): Promise<PublicEffectGalleryPositionRow[]>;
  getPublicTripReportBrowseRows(excerptSourceLength: number): Promise<PublicTripReportBrowseRow[]>;
  getPublicTripReportPreviewsBySubstanceNames(names: readonly string[]): Promise<PublicTripReportPreviewRow[]>;
  getPublicTripReportsByContributor(profileKey: string, authorNames: readonly string[]): Promise<PublicTripReportContributorRow[]>;
  getPublicGalleryMembershipRows(): Promise<PublicGalleryMembershipRow[]>;
  getPublicArtistCreditRows(
    hasMediaBaseUrl: boolean,
    withheldEffectSlugs: readonly string[],
  ): Promise<PublicArtistCreditSummaryRow[]>;
  getPublicGlossaryUsageEffectRows(stems?: readonly string[]): Promise<Doc<"subjectiveEffects">[]>;
  getPublicGlossaryUsageArticleRows(stems?: readonly string[]): Promise<PublicGlossaryUsageArticleRow[]>;
  getPublicTranslationReplicationRows(hasMediaBaseUrl: boolean): Promise<PublicTranslationReplicationRow[]>;
  getPublicAudioReplicationRows(): Promise<PublicAudioReplicationRow[]>;
  searchPublicPlaylistCandidateRows(args: {
    words: readonly string[];
    limit: number;
    offset: number;
  }): Promise<PublicPlaylistCandidateRow[]>;
  getPublicPlaylistCandidateRowsBySlugs(slugs: readonly string[]): Promise<PublicPlaylistCandidateRow[]>;
  getPublicSitemapReplicationRows(): Promise<PublicSitemapReplicationRow[]>;
  getPublicReplicationsByEffect(effectSlug: string): Promise<Doc<"replications">[]>;
  getPublicEffectShowcaseReplicationRows(effectSlugs: readonly string[]): Promise<PublicEffectShowcaseReplicationRow[]>;
  getPublicDisplayableArtistNames(): Promise<string[]>;
  getPublicArtistGalleryRows(artists: readonly string[]): Promise<PublicGalleryPageRow[]>;
  getReplicationsBySlugs(slugs: readonly string[]): Promise<Doc<"replications">[]>;
  getPublicEffectReplicationPage(args: { effectSlug: string; cursor?: string; limit: number }): Promise<PublicEffectReplicationPage>;
  getPublishedArticleIndex(): Promise<PublishedArticleIndexRow[]>;
  getPublishedBlogIndex(): Promise<PublishedBlogIndexRow[]>;
}

export interface EditorialProjectionReads extends PublicProjectionReads {
  getMoleculePickerPage(args: { numItems: number; cursor: string | null }): Promise<MoleculePickerPage>;
  getMoleculeSourceBySlug(slug: string): Promise<MoleculeSourceRow | null>;
  getMoleculeEditSourceBySlug(slug: string): Promise<MoleculeEditSourceRow | null>;
  getEditorLibraryPage(args: { numItems: number; cursor: string | null }): Promise<EditorLibraryPage>;
  getSubstanceGalleryCurationCandidatesPage(args: {
    numItems: number;
    cursor: string | null;
  }): Promise<SubstanceGalleryCurationCandidatePage>;
  getStudioReplicationTotal(): Promise<number>;
  getPublishedArticleRevisions(slugs?: readonly string[]): Promise<Array<{ slug: string; revision: string }>>;
  getReviewRecommendationRows(): Promise<ReviewRecommendationRow[]>;
  getFeedbackQueuePage(
    table: FeedbackQueueTable,
    options: FeedbackQueuePageOptions,
  ): Promise<{ rows: StoredDocument[]; nextCursor: string | null }>;
  getFeedbackQueueCounts(table: FeedbackQueueTable, search: string | undefined): Promise<FeedbackQueueStatusCounts>;
  getFeedbackCountByStatuses(table: FeedbackQueueTable, statuses: readonly string[]): Promise<number>;
  getSubmittedProposalCount(proposedBy?: string): Promise<number>;
  getCitationEvidenceReviewRows(slug: string): Promise<CitationEvidenceReviewRow[]>;
  getOpenCitationArticleCount(): Promise<number>;
  getCitationQueueSummaries(): Promise<CitationQueueSummary[]>;
  getReplicationPlaylistSummaryRows(ownerEmail?: string): Promise<ReplicationPlaylistSummaryRow[]>;
}
