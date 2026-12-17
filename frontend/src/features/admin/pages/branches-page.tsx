import { useState } from 'react';
import { Plus } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { DataTable, type Column } from '@/components/common/data-table';
import { FormField } from '@/components/common/form-field';
import { PageHeader } from '@/components/common/page';
import { StatusBadge } from '@/components/common/status-badge';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { GENERIC_STATUS } from '@/constants/status';
import { Can, useCan } from '@/routes/guards';
import type { Branch } from '@/types/api';
import { useAdminList, useAdminMutation } from '../api';
import { SimpleSelect } from '../components/branch-select';

export default function BranchesPage() {
  const q = useAdminList<Branch>('branches', '/branches', { limit: 100 });
  const [editing, setEditing] = useState<Branch | 'new' | null>(null);
  const can = useCan();
  const cols: Column<Branch>[] = [
    { key: 'n', header: 'Branch', cell: (b) => <span><span className="block font-semibold text-ink">{b.name}</span><span className="font-mono text-[11px] text-muted">{b.code}</span></span> },
    { key: 'a', header: 'Address', cell: (b) => <span className="line-clamp-2 max-w-xs">{b.address}, {b.city} {b.pincode}</span> },
    { key: 'p', header: 'Phone', cell: (b) => b.phone ?? '—' },
    { key: 'c', header: 'Customers', align: 'center', cell: (b) => b._count?.customers ?? '—' },
    { key: 'e', header: 'Enrollments', align: 'center', cell: (b) => b._count?.enrollments ?? '—' },
    { key: 'u', header: 'Staff', align: 'center', cell: (b) => b._count?.users ?? '—' },
    { key: 's', header: 'Status', cell: (b) => <StatusBadge status={b.status} map={GENERIC_STATUS} /> },
  ];
  return (
    <>
      <PageHeader eyebrow="Administration" title="Branches" description="Every customer, enrollment and payment is traceable to a branch." actions={<Can perm="branches.manage"><Button onClick={() => setEditing('new')}><Plus /> New branch</Button></Can>} />
      <DataTable columns={cols} rows={q.data?.items} loading={q.isPending} error={q.error} onRowClick={can('branches.manage') ? setEditing : undefined} empty="No branches" caption="Branches" />
      {editing && <BranchDialog branch={editing === 'new' ? undefined : editing} onClose={() => setEditing(null)} />}
    </>
  );
}

function BranchDialog({ branch, onClose }: { branch?: Branch; onClose: () => void }) {
  const qc = useQueryClient();
  const [v, setV] = useState({ name: branch?.name ?? '', code: branch?.code ?? '', address: branch?.address ?? '', city: branch?.city ?? '', state: branch?.state ?? '', pincode: branch?.pincode ?? '', phone: branch?.phone ?? '', email: branch?.email ?? '', openingHours: branch?.openingHours ?? '', status: branch?.status ?? 'ACTIVE' });
  const set = (k: keyof typeof v) => (e: React.ChangeEvent<HTMLInputElement>) => setV((s) => ({ ...s, [k]: e.target.value }));
  const clean = Object.fromEntries(Object.entries(v).filter(([, x]) => x !== ''));
  const save = useAdminMutation<void>(() => (branch ? { method: 'PATCH', url: `/branches/${branch.id}`, data: { ...clean, code: undefined } } : { method: 'POST', url: '/branches', data: { ...clean, status: undefined } }), { invalidate: ['branches'], success: 'Branch saved' });
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent size="lg">
        <DialogHeader><DialogTitle>{branch ? 'Edit branch' : 'New branch'}</DialogTitle></DialogHeader>
        <div className="grid gap-4 sm:grid-cols-2">
          <FormField label="Name" required><Input value={v.name} onChange={set('name')} /></FormField>
          <FormField label="Code" required hint="Uppercase, e.g. BLR"><Input value={v.code} onChange={(e) => setV((s) => ({ ...s, code: e.target.value.toUpperCase() }))} disabled={!!branch} /></FormField>
          <FormField label="Address" required className="sm:col-span-2"><Input value={v.address} onChange={set('address')} /></FormField>
          <FormField label="City" required><Input value={v.city} onChange={set('city')} /></FormField>
          <FormField label="State" required><Input value={v.state} onChange={set('state')} /></FormField>
          <FormField label="PIN code" required><Input value={v.pincode} onChange={set('pincode')} maxLength={6} /></FormField>
          <FormField label="Phone" optional><Input value={v.phone} onChange={set('phone')} /></FormField>
          <FormField label="Email" optional><Input type="email" value={v.email} onChange={set('email')} /></FormField>
          <FormField label="Opening hours" optional><Input value={v.openingHours} onChange={set('openingHours')} /></FormField>
          {branch && <FormField label="Status"><SimpleSelect label="Status" value={v.status} onChange={(s) => setV((x) => ({ ...x, status: s as 'ACTIVE' }))} options={[['ACTIVE', 'Active'], ['INACTIVE', 'Inactive']]} className="w-full" /></FormField>}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button loading={save.isPending} onClick={async () => { await save.mutateAsync(); void qc.invalidateQueries({ queryKey: ['public-config'] }); onClose(); }}>Save branch</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
