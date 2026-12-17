import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { request, staffApi } from '@/api/client';
import { SectionHeading } from '@/components/common/page';
import type { AuditLog, Paginated } from '@/types/api';
import { AuditTable } from './tables';

export function AdminActivity() {
  const q = useQuery({
    queryKey: ['admin', 'audit', 'recent'],
    queryFn: () => request<Paginated<AuditLog>>(staffApi, { url: '/audit-logs', params: { actorType: 'USER', limit: 8, order: 'desc' } }),
    refetchInterval: 15_000,
  });
  return (
    <section className="mb-8">
      <SectionHeading title="Recent admin activity" action={<Link to="/admin/audit-logs?actorType=USER" className="text-sm font-semibold text-brand-ink hover:underline">View all activity</Link>} />
      <p className="mb-3 text-sm text-muted">Who changed what in this store, with the exact time in IST. Select an entry for details.</p>
      <AuditTable rows={q.data?.items} loading={q.isPending} error={q.error} onRetry={() => q.refetch()} />
    </section>
  );
}
