import { SmartLink } from "@/components/common/SmartLink";
import { PageHeader } from "@/components/layout/PageHeader";
import { PublicContentShell } from "@/components/layout/PublicPagePrimitives";
import { PublicMarkdownBody } from "@/components/pages/PublicMarkdownBody";
import { icons } from "@/utils/iconNames";
import { getPublicRoutePath } from "@/utils/publicRouteIdentity";
import type { BlogPostViewModel } from "../domain/blogPostModel";

interface BlogPostPageProps {
  post: BlogPostViewModel;
}

export function BlogPostPage({ post }: BlogPostPageProps) {
  return (
    <PublicContentShell width="narrow" focusTarget>
      <PageHeader align="left" className="mb-0" title={post.title} titleClassName="type-item-title sm:max-w-none" mobileTitleLayout="wrap" icon={icons.notebookText} />

      {post.dateLabel || post.author ? (
        <p className="theme-text-faint mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
          {post.dateLabel && post.dateTime ? (
            <time dateTime={post.dateTime}>{post.dateLabel}</time>
          ) : null}
          {post.dateLabel && post.author ? <span aria-hidden>·</span> : null}
          {post.author ? <span>{post.author}</span> : null}
        </p>
      ) : null}

      <article className="mt-8">
        <PublicMarkdownBody content={post.body} />
      </article>

      <p className="mt-12">
        <SmartLink
          href={getPublicRoutePath({ family: "blog" })}
          className="theme-link-muted text-sm font-medium transition hover:underline hover:underline-offset-2"
        >
          ← All posts
        </SmartLink>
      </p>
    </PublicContentShell>
  );
}
