import type { SubstanceArticle } from "@/schema";
import {
  blockingArticleIssues,
  checkArticleChange,
  describeArticleChangeIssue,
  type ArticleChangeIssue,
  type ArticleDocument,
} from "../../../../server/lib/articleLifecycleValidation";
import { ARTICLE_SECTION_LABELS, articleSectionForPath, type ArticleEditorSection } from "../articleSections";
import { placeWords } from "./changeNote";

export type ArticleIssue = ArticleChangeIssue & { sectionId: ArticleEditorSection | null };

export type ArticleIssueOptions = { publication?: boolean; baseArticle?: SubstanceArticle | null };

const REFERENCE_PATH = /^references\[(\d+)\]/;

export function referenceIndexForPath(path: string): number | null {
  const match = REFERENCE_PATH.exec(path);
  return match ? Number(match[1]) : null;
}

export function articleChangeIssues(article: SubstanceArticle, before: SubstanceArticle, options: ArticleIssueOptions = {}): ArticleIssue[] {
  const { publication = true, baseArticle = null } = options;
  try {
    const { issues } = checkArticleChange(
      before as unknown as ArticleDocument,
      article,
      publication,
      false,
      baseArticle ? { baseArticle: baseArticle as unknown as ArticleDocument } : {},
    );
    return issues.map((issue) => ({ ...issue, sectionId: articleSectionForPath(issue.path) }));
  } catch (failure) {
    return [{ path: "article", message: failure instanceof Error ? failure.message : "The article change is invalid.", severity: "error", sectionId: null }];
  }
}

export function articleIssuesBlocking(issues: readonly ArticleIssue[], publication = true, tolerateWarnings = false): ArticleIssue[] {
  return blockingArticleIssues(issues, publication, tolerateWarnings) as ArticleIssue[];
}

export function describeArticleIssue(issue: ArticleIssue): string {
  if (issue.path === "article") return issue.message;
  if (issue.reference) return describeArticleChangeIssue(issue);
  return `${placeWords(issue.path)}: ${issue.message}`;
}

export function articleIssueActionLabel(issue: ArticleIssue): string | null {
  if (issue.reference) return `Fix reference #${issue.reference.number}`;
  return issue.sectionId ? `Edit ${ARTICLE_SECTION_LABELS[issue.sectionId].toLowerCase()}` : null;
}

export function articleIssueFieldPath(path: string): string {
  return path.replace(/\[(\d+)\]/g, ".$1");
}
