import { SmartLink } from "@/components/common/SmartLink";
import type { PublicTranslationCredit } from "@/data/content/translationCredits";
import { cn } from "@/lib/utils";

export function TranslationCredits({
  title,
  credits,
  community,
  className,
}: {
  title: string;
  credits: readonly PublicTranslationCredit[];
  community?: { title: string; names: readonly string[] };
  className?: string;
}) {
  const curated = new Set(credits.map((credit) => credit.displayName));
  const names = (community?.names ?? []).filter((name) => !curated.has(name));
  if (credits.length === 0 && names.length === 0) return null;
  return (
    <section aria-label={title} className={cn("space-y-2", className)}>
      <h2 className="theme-text-faint text-[11px] font-semibold uppercase tracking-[0.24em]">{title}</h2>
      {credits.length > 0 ? (
        <ul className="space-y-1">
          {credits.map((credit) => (
            <li key={credit.key} className="theme-text-secondary text-sm leading-6">
              {/^https?:\/\//i.test(credit.href) ? (
                <a className="theme-text-primary font-medium underline" href={credit.href} rel="noopener noreferrer" target="_blank">
                  {credit.displayName}
                </a>
              ) : (
                <SmartLink className="theme-text-primary font-medium underline" href={credit.href}>
                  {credit.displayName}
                </SmartLink>
              )}
              <span aria-hidden="true"> · </span>
              <span>{credit.contribution}</span>
            </li>
          ))}
        </ul>
      ) : null}
      {community && names.length > 0 ? (
        <p className="theme-text-secondary text-sm leading-6">
          <span className="theme-text-muted">{community.title}</span>
          <span aria-hidden="true"> · </span>
          <span className="theme-text-primary">{names.join(" · ")}</span>
        </p>
      ) : null}
    </section>
  );
}
