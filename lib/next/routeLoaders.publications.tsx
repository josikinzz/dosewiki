import { msg } from "../../src/i18n/messages";
import { translateMessage } from "../../src/i18n/serverMessages";
import "server-only";

import { cache } from "react";
import {
  getPublishedPublicationIndex,
  getPublicEffectIndexArticleBySlug,
  getPublicEffectIndexPostBySlug,
  getPublicEffectIndexPosts,
  type PublicEffectIndexArticle,
} from "@server/data/publicData";
import { getPublicContributorIdentitiesByLookupKeys } from "../data/publicData.contributors";
import type { ArticleIndexEntry } from "../../src/features/articles/domain/articlesIndex";
import { getLocalizedPublicArticlePage, getLocalizedPublicArticles } from "@server/translation/localizedRecords";
import type { PageReviewState } from "@server/translation/pageReview";
import type { LiveLocale } from "@server/next/localeHostPolicy";
import { buildBlogPostExcerpt, toBlogPostViewModel, type BlogPostViewModel } from "../../src/features/blog/domain/blogPostModel";
import { toWritingBlogPost, toWritingBlogIndexPost, writingBlogPostSummary, type WritingBlogPost, type WritingBlogIndexPost } from "../../src/features/blog/domain/writingBlogModel";
import { SITE_FLAVOR_CONFIG } from "../../src/config/siteFlavor";
import type { ArticleBylineAuthor } from "../../src/features/articles/domain/articleByline";
import { findContributorProfileByKeyOrAlias, normalizeProfileKey } from "../contributorProfileIdentity";
import { articlesIndexEmptyState, blogIndexEmptyState, type PublicRouteEmptyState } from "./publicRouteOutcomes";
import { getPublicRoutePath } from "./publicSite";
import type { NotFoundRouteResult, OkRouteResult } from "./routeLoaderResults";

export type ArticleRouteResult =
  | (OkRouteResult<{
      article: PublicEffectIndexArticle;
      bylineAuthors: ArticleBylineAuthor[];
    }> & { review?: PageReviewState })
  | NotFoundRouteResult;

export async function resolveArticleBylineAuthors(
  article: Pick<PublicEffectIndexArticle, "authorProfileKeys">,
): Promise<ArticleBylineAuthor[]> {
  const keys = article.authorProfileKeys ?? [];

  if (keys.length === 0) {
    return [];
  }

  const profiles = await getPublicContributorIdentitiesByLookupKeys(keys);
  const seen = new Set<string>();
  const authors: ArticleBylineAuthor[] = [];

  for (const rawKey of keys) {
    const profile = findContributorProfileByKeyOrAlias(profiles, normalizeProfileKey(rawKey));

    if (!profile || seen.has(profile.key)) {
      continue;
    }

    seen.add(profile.key);
    authors.push({
      key: profile.key,
      name: profile.displayName,
      href: getPublicRoutePath({ family: "contributor", params: { profileKey: profile.key } }),
      ...(profile.avatarUrl ? { avatarSrc: profile.avatarUrl } : {}),
    });
  }

  return authors;
}

function isArticleKind(article: Pick<PublicEffectIndexArticle, "kind">): boolean {
  return article.kind !== "blog";
}

function isBlogKind(article: Pick<PublicEffectIndexArticle, "kind">): boolean {
  return article.kind === "blog";
}

export const loadArticleRoute = cache(async (slug: string, locale: LiveLocale | null = null): Promise<ArticleRouteResult> => {
  const localized = locale ? await getLocalizedPublicArticlePage(slug, locale.code) : null;
  const article = locale
    ? localized?.record ?? null
    : await getPublicEffectIndexArticleBySlug(slug);

  if (!article || !isArticleKind(article)) {
    return { kind: "not-found" };
  }

  const bylineAuthors = await resolveArticleBylineAuthors(article);

  return {
    kind: "ok",
    ...(localized ? { review: localized.review } : {}),
    pageProps: { article, bylineAuthors },
    metadata: {
      title: article.title,
      description:
        article.shortDescription?.trim()
          || translateMessage(locale?.code ?? "en", msg("{{title}} Effect Index article."), { title: article.title }),
      noIndex: article.publication_status !== "published",
    },
    canonicalRoute: { family: "article", params: { slug } },
  };
});

export type ArticlesIndexRouteResult = OkRouteResult<{
  articles: ArticleIndexEntry[];
  emptyState?: PublicRouteEmptyState;
}>;

export const loadArticlesIndexRoute = cache(
  async (locale: LiveLocale | null = null): Promise<ArticlesIndexRouteResult> => {
    const published = locale
      ? await getLocalizedPublicArticles(locale.code)
      : await getPublishedPublicationIndex("article");
    const articles = published.filter(isArticleKind);

    return {
      kind: "ok",
      pageProps: {
        articles,
        emptyState:
          articles.length === 0 ? articlesIndexEmptyState : undefined,
      },
      metadata: {
        title: msg("Articles"),
        description: translateMessage(
          locale?.code ?? "en",
          msg("Browse {{count}} published Effect Index articles in {{siteName}}."),
          { count: articles.length, siteName: SITE_FLAVOR_CONFIG.name },
        ),
      },
      canonicalRoute: { family: "articles" },
    };
  },
);

export type BlogIndexRouteResult = OkRouteResult<{
  posts: BlogPostViewModel[];
  emptyState?: PublicRouteEmptyState;
}>;

export const loadBlogIndexRoute = cache(async (): Promise<BlogIndexRouteResult> => {
  const posts = (await getPublicEffectIndexPosts()).map(toBlogPostViewModel);

  return {
    kind: "ok",
    pageProps: {
      posts,
      emptyState: posts.length === 0 ? blogIndexEmptyState : undefined,
    },
    metadata: {
      title: "Blog",
      description: `Announcements and site updates from the ${SITE_FLAVOR_CONFIG.name} archive.`,
    },
    canonicalRoute: { family: "blog" },
  };
});

export type BlogPostRouteResult =
  | OkRouteResult<{ post: BlogPostViewModel }>
  | NotFoundRouteResult;

export const loadBlogPostRoute = cache(async (slug: string): Promise<BlogPostRouteResult> => {
  const post = await getPublicEffectIndexPostBySlug(slug);

  if (!post) {
    return { kind: "not-found" };
  }

  const viewModel = toBlogPostViewModel(post);

  return {
    kind: "ok",
    pageProps: { post: viewModel },
    metadata: {
      title: viewModel.title,
      description:
        buildBlogPostExcerpt(viewModel.body, 160) ||
        `${viewModel.title}: a post from the ${SITE_FLAVOR_CONFIG.name} archive.`,
    },
    canonicalRoute: { family: "blogPost", params: { slug: viewModel.slug } },
  };
});

export type WritingBlogIndexRouteResult = OkRouteResult<{
  posts: WritingBlogIndexPost[];
  emptyState?: PublicRouteEmptyState;
}>;

export const loadWritingBlogIndexRoute = cache(
  async (): Promise<WritingBlogIndexRouteResult> => {
    const rows = await getPublishedPublicationIndex("blog");
    const posts = rows.map((row) => toWritingBlogIndexPost(row));

    return {
      kind: "ok",
      pageProps: {
        posts,
        emptyState: posts.length === 0 ? blogIndexEmptyState : undefined,
      },
      metadata: {
        title: "Blog",
        description: `News, notes and long-form writing from ${SITE_FLAVOR_CONFIG.name}.`,
      },
      canonicalRoute: { family: "blog" },
    };
  },
);

export type WritingBlogPostRouteResult =
  | OkRouteResult<{ post: WritingBlogPost }>
  | NotFoundRouteResult;

export const loadWritingBlogPostRoute = cache(
  async (slug: string): Promise<WritingBlogPostRouteResult> => {
    const row = await getPublicEffectIndexArticleBySlug(slug);

    if (!row || !isBlogKind(row)) {
      return { kind: "not-found" };
    }

    const post = toWritingBlogPost(row, await resolveArticleBylineAuthors(row));

    return {
      kind: "ok",
      pageProps: { post },
      metadata: {
        title: post.title,
        description:
          writingBlogPostSummary(post, 160) ||
          `${post.title}: a post from ${SITE_FLAVOR_CONFIG.name}.`,
      },
      canonicalRoute: { family: "blogPost", params: { slug: post.slug } },
    };
  },
);
