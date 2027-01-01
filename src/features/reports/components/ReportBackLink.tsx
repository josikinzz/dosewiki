'use client';

import { useSearchParams } from 'next/navigation';
import { Suspense, type ReactNode } from 'react';
import { SmartLink as Link } from '@/components/common/SmartLink';
import { Icon } from '@/components/common/Icon';
import { Button } from '@/components/ui/button';
import { useT } from '@/i18n/client';
import { publicHref } from '@/utils/publicHref';
import {
  getReportBackTarget,
  type ReportBackTarget,
  type SubstanceLookupRecord,
} from '../domain/tripReportIndex';

interface ReportOriginProps {
  substanceBySlug: Record<string, SubstanceLookupRecord>;
}

const WRAPPING_PILL_CLASS =
  'h-auto min-h-8 max-w-full min-w-0 whitespace-normal py-1.5 text-start [&>svg]:shrink-0';

function withReportOrigin(Render: (props: { target: ReportBackTarget }) => ReactNode) {
  function FromAware({ substanceBySlug }: ReportOriginProps) {
    const t = useT();
    const from = useSearchParams().get('from');
    return <Render target={getReportBackTarget({ substanceBySlug, fromSubstanceSlug: from, translate: t })} />;
  }
  function Direct({ substanceBySlug }: ReportOriginProps) {
    const t = useT();
    return <Render target={getReportBackTarget({ substanceBySlug, translate: t })} />;
  }
  return function WithOrigin(props: ReportOriginProps) {
    return (
      <Suspense fallback={<Direct {...props} />}>
        <FromAware {...props} />
      </Suspense>
    );
  };
}

export const ReportBackLink = withReportOrigin(function BackButton({ target }) {
  return (
    <Button variant="secondary" shape="pill" size="pill" asChild className={`w-fit ${WRAPPING_PILL_CLASS}`}>
      <Link href={target.href}>
        <Icon icon="lucide:arrow-left" size={16} />
        <span className="min-w-0">{target.label}</span>
      </Link>
    </Button>
  );
});

export const ReportFooterActions = withReportOrigin(function FooterActions({ target }) {
  const t = useT();
  const submit = (
    <Link href={publicHref.reportSubmission()}>
      <Icon icon="lucide:pencil-line" size={16} />
      <span className="min-w-0">{t('Submit your report')}</span>
    </Link>
  );

  return (
    <footer className="theme-report-dossier mt-2 flex flex-col gap-4 rounded-card px-5 py-5 sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0 space-y-1">
        <p className="theme-text-primary text-base font-semibold">{t('Lived through something similar?')}</p>
        <p className="theme-text-muted text-sm">
          {target.substanceSlug
            ? t('Return to the article you came from, or share your own experience.')
            : t('Share your own experience, or keep reading from the collection.')}
        </p>
      </div>
      <div className="flex min-w-0 flex-wrap items-center gap-2.5 sm:shrink-0">
        {target.substanceSlug ? (
          <>
            <Button variant="accent" size="pill" asChild className={`w-fit rounded-full ${WRAPPING_PILL_CLASS}`}>
              <Link href={target.href}>
                <Icon icon="lucide:arrow-left" size={16} />
                <span className="min-w-0">{target.label}</span>
              </Link>
            </Button>
            <Button variant="secondary" shape="pill" size="pill" asChild className={`w-fit ${WRAPPING_PILL_CLASS}`}>
              {submit}
            </Button>
          </>
        ) : (
          <>
            <Button variant="accent" size="pill" asChild className={`w-fit rounded-full ${WRAPPING_PILL_CLASS}`}>
              {submit}
            </Button>
            <Button variant="secondary" shape="pill" size="pill" asChild className={`w-fit ${WRAPPING_PILL_CLASS}`}>
              <Link href={publicHref.reports()}>
                <Icon icon="lucide:library" size={16} />
                <span className="min-w-0">{t('Browse more reports')}</span>
              </Link>
            </Button>
          </>
        )}
      </div>
    </footer>
  );
});
