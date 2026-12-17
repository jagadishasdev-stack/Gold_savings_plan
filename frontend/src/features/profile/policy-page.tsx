import { useParams } from 'react-router-dom';
import { PageHeader } from '@/components/common/page';
import { CardSkeleton, ErrorState } from '@/components/common/states';
import { Card } from '@/components/ui/card';
import { DOCUMENT_ROUTES } from '@/constants/status';
import type { DocumentKind } from '@/types/api';
import { formatDate } from '@/utils/format';
import { usePolicy } from './api';
import { Markdown } from './markdown';

const SLUGS = Object.fromEntries(Object.entries(DOCUMENT_ROUTES).map(([kind, r]) => [r.slug, kind as DocumentKind]));

export default function PolicyPage() {
  const { slug = '' } = useParams();
  const q = usePolicy(SLUGS[slug]);
  return (
    <div className="mx-auto max-w-3xl">
      {q.isPending ? (
        <CardSkeleton />
      ) : q.isError ? (
        <ErrorState error={q.error} onRetry={() => q.refetch()} />
      ) : (
        <>
          <PageHeader back eyebrow={`Version ${q.data.version} · Updated ${formatDate(q.data.publishedAt)}`} title={q.data.title} />
          <Card className="p-6 sm:p-10">
            <Markdown source={q.data.content} />
          </Card>
        </>
      )}
    </div>
  );
}
