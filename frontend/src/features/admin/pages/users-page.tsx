import { useState } from 'react';
import { Plus } from 'lucide-react';
import { DataTable, type Column } from '@/components/common/data-table';
import { FormField } from '@/components/common/form-field';
import { PageHeader } from '@/components/common/page';
import { Pagination, SearchBar } from '@/components/common/search-filter';
import { Badge, StatusBadge } from '@/components/common/status-badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/controls';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { AffixInput, Input } from '@/components/ui/input';
import { GENERIC_STATUS } from '@/constants/status';
import { useBranding } from '@/hooks/use-branding';
import { useListParams } from '@/hooks/use-list-params';
import { Can, useCan } from '@/routes/guards';
import { useSession } from '@/store/session.store';
import type { Role, StaffUser } from '@/types/api';
import { formatDateTime } from '@/utils/format';
import { useAdminGet, useAdminList, useAdminMutation } from '../api';
import { SimpleSelect } from '../components/branch-select';
import { PASSWORD_HINT, PASSWORD_RULE } from '../password';
import { CreateAdminDialog, useCanCreateAdmin } from '../components/create-admin-dialog';

export default function UsersPage() {
  const [creatingAdmin, setCreatingAdmin] = useState(false);
  const canCreateAdmin = useCanCreateAdmin();
  const { values, page, set } = useListParams({});
  const q = useAdminList<StaffUser>('users', '/users', { page, search: values.search });
  const [editing, setEditing] = useState<StaffUser | 'new' | null>(null);
  const can = useCan();
  const cols: Column<StaffUser>[] = [
    { key: 'n', header: 'Name', cell: (u) => <span><span className="block font-semibold text-ink">{u.name}</span><span className="text-xs text-muted">{[u.mobile, u.email].filter(Boolean).join(' · ')}</span></span> },
    { key: 'pw', header: 'Sign-in', cell: (u) => <span className="flex flex-wrap gap-1"><Badge tone="neutral" dot={false}>OTP</Badge>{u.hasPassword && <Badge tone="info" dot={false}>Password</Badge>}{u.lockedUntil && new Date(u.lockedUntil) > new Date() && <Badge tone="danger">Locked</Badge>}</span> },
    { key: 'r', header: 'Roles', cell: (u) => <span className="flex flex-wrap gap-1">{u.roles.map((r) => <Badge key={r.code} tone="brand" dot={false}>{r.name}</Badge>)}</span> },
    { key: 'b', header: 'Branch', cell: (u) => u.branch?.name ?? 'All branches' },
    { key: 'l', header: 'Last sign-in', cell: (u) => (u.lastLoginAt ? formatDateTime(u.lastLoginAt) : 'Never') },
    { key: 's', header: 'Status', cell: (u) => <StatusBadge status={u.status} map={GENERIC_STATUS} /> },
  ];
  return (
    <>
      <PageHeader eyebrow="Administration" title="Admins & staff" description="Give each person their own account. Admins sign in with mobile OTP and their changes are recorded in Admin activity." actions={<div className="flex gap-2"><Can perm="users.manage"><Button variant="outline" onClick={() => setEditing('new')}><Plus /> New staff</Button></Can>{canCreateAdmin && <Button onClick={() => setCreatingAdmin(true)}><Plus /> Create admin</Button>}</div>} />
      <SearchBar className="mb-5 sm:w-72" placeholder="Search name, mobile, email" value={values.search} onChange={(v) => set({ search: v })} />
      <DataTable columns={cols} rows={q.data?.items} loading={q.isPending} error={q.error} onRowClick={can('users.manage') ? setEditing : undefined} empty="No users" caption="Users" />
      {q.data && <Pagination page={page} totalPages={q.data.meta.totalPages} total={q.data.meta.total} onChange={(p) => set({ page: p })} />}
      {editing && <UserDialog user={editing === 'new' ? undefined : editing} onClose={() => setEditing(null)} />}
      {creatingAdmin && <CreateAdminDialog onClose={() => setCreatingAdmin(false)} />}
    </>
  );
}

function UserDialog({ user, onClose }: { user?: StaffUser; onClose: () => void }) {
  const roles = useAdminGet<Role[]>('roles', '/roles');
  const { branches } = useBranding();
  const myRoles = useSession((s) => s.staff.profile?.roles ?? []);
  const myRank = Math.min(...(roles.data?.filter((r) => myRoles.includes(r.code)).map((r) => r.rank) ?? [0]));
  const assignable = roles.data?.filter((r) => (r.assignable ?? r.rank > myRank) && r.code !== 'CUSTOMER') ?? [];
  const [v, setV] = useState({
    name: user?.name ?? '', mobile: user?.mobile ?? '', email: user?.email ?? '', username: user?.username ?? '', password: '', branchId: user?.branchId ?? 'ALL',
    status: user?.status ?? 'ACTIVE', roles: user?.roles.map((r) => r.code) ?? ['STAFF'],
  });
  const passwordOk = !v.password || PASSWORD_RULE.test(v.password);
  const data = {
    name: v.name, email: v.email.trim().toLowerCase() || undefined, username: v.username.trim().toLowerCase() || undefined, password: v.password || undefined,
    roles: v.roles, branchId: v.branchId === 'ALL' ? (user ? null : undefined) : v.branchId,
  };
  const unlock = useAdminMutation<void>(() => ({ method: 'POST', url: `/users/${user?.id}/unlock` }), { invalidate: ['users'], success: 'Account unlocked' });
  const locked = !!user?.lockedUntil && new Date(user.lockedUntil) > new Date();
  const save = useAdminMutation<void>(() => (user ? { method: 'PATCH', url: `/users/${user.id}`, data: { ...data, status: v.status } } : { method: 'POST', url: '/users', data: { ...data, mobile: v.mobile } }), { invalidate: ['users'], success: 'User saved' });
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader><DialogTitle>{user ? 'Edit user' : 'New user'}</DialogTitle><DialogDescription>Role and status changes take effect at the user’s next token refresh (within 15 minutes); deactivation signs them out immediately.</DialogDescription></DialogHeader>
        <div className="grid gap-4 sm:grid-cols-2">
          <FormField label="Name" required className="sm:col-span-2"><Input value={v.name} onChange={(e) => setV((s) => ({ ...s, name: e.target.value }))} /></FormField>
          <FormField label="Mobile" required><AffixInput prefix="+91" value={v.mobile} disabled={!!user} maxLength={10} onChange={(e) => setV((s) => ({ ...s, mobile: e.target.value.replace(/\D/g, '') }))} /></FormField>
          <FormField label="Email" optional hint="Used to sign in and for password resets"><Input type="email" value={v.email} onChange={(e) => setV((s) => ({ ...s, email: e.target.value }))} /></FormField>
          <FormField label="Username" optional><Input value={v.username} autoComplete="off" onChange={(e) => setV((s) => ({ ...s, username: e.target.value.toLowerCase().replace(/[^a-z0-9._-]/g, '') }))} /></FormField>
          <FormField label={user?.hasPassword ? 'Reset password' : 'Password'} optional hint={user ? 'Leave empty to keep the current password. Setting one signs the user out.' : PASSWORD_HINT} error={passwordOk ? undefined : PASSWORD_HINT}>
            <Input type="password" autoComplete="new-password" value={v.password} onChange={(e) => setV((s) => ({ ...s, password: e.target.value }))} />
          </FormField>
          <FormField label="Branch access"><SimpleSelect label="Branch" value={v.branchId} onChange={(b) => setV((s) => ({ ...s, branchId: b }))} options={[['ALL', 'All branches'], ...branches.map((b) => [b.id, b.name] as [string, string])]} className="w-full" /></FormField>
          {user && <FormField label="Status"><SimpleSelect label="Status" value={v.status} onChange={(st) => setV((s) => ({ ...s, status: st as 'ACTIVE' }))} options={[['ACTIVE', 'Active'], ['INACTIVE', 'Inactive'], ['BLOCKED', 'Blocked']]} className="w-full" /></FormField>}
          <fieldset className="sm:col-span-2">
            <legend className="mb-2 text-[13px] font-semibold text-ink-2">Roles</legend>
            <div className="grid gap-2 sm:grid-cols-2">
              {assignable.map((r) => (
                <label key={r.code} className="flex items-start gap-3 rounded-lg border border-line p-3">
                  <Checkbox checked={v.roles.includes(r.code)} onCheckedChange={(c) => setV((s) => ({ ...s, roles: c ? [...s.roles, r.code] : s.roles.filter((x) => x !== r.code) }))} className="mt-0.5" />
                  <span><span className="block text-sm font-semibold text-ink">{r.name}</span><span className="text-xs text-muted">{r.description}</span></span>
                </label>
              ))}
            </div>
          </fieldset>
        </div>
        <DialogFooter>
          {locked && <Button variant="outline" className="sm:mr-auto" loading={unlock.isPending} onClick={() => unlock.mutate()}>Unlock account</Button>}
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button disabled={!v.name.trim() || !v.roles.length || !passwordOk || (!user && !/^[6-9]\d{9}$/.test(v.mobile))} loading={save.isPending} onClick={async () => { await save.mutateAsync(); onClose(); }}>Save user</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
