import { Fragment, useState } from 'react';
import { Check, Pencil, Plus } from 'lucide-react';
import { FormField } from '@/components/common/form-field';
import { PageHeader } from '@/components/common/page';
import { CardSkeleton, ErrorState } from '@/components/common/states';
import { Badge } from '@/components/common/status-badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/controls';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Can, useCan } from '@/routes/guards';
import { useSession } from '@/store/session.store';
import type { Role } from '@/types/api';
import { useAdminGet, useAdminMutation } from '../api';

type Groups = { group: string; codes: string[] }[];

const label = (code: string) => code.split('.').pop()!.replace(/_/g, ' ');

/**
 * Roles & permissions. Built-in roles are fixed; admins can add custom roles
 * made of permissions they hold themselves, ranked below their own role.
 */
export default function RolesPage() {
  const q = useAdminGet<Role[]>('roles', '/roles');
  const groups = useAdminGet<Groups>('permission-groups', '/permissions');
  const [editing, setEditing] = useState<Role | 'new' | null>(null);
  if (q.isPending || groups.isPending) return <CardSkeleton />;
  if (q.isError) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  if (groups.isError) return <ErrorState error={groups.error} onRetry={() => groups.refetch()} />;
  const roles = q.data.filter((r) => r.code !== 'CUSTOMER');

  return (
    <>
      <PageHeader
        eyebrow="System"
        title="Roles & permissions"
        description="Granular permissions control every screen and API. Branch-level users only see their own branch's data."
        actions={<Can perm="roles.manage"><Button onClick={() => setEditing('new')}><Plus /> New custom role</Button></Can>}
      />
      <div className="overflow-x-auto rounded-xl border border-line bg-surface shadow-soft">
        <table className="w-full min-w-[820px] text-sm">
          <caption className="sr-only">Permission matrix</caption>
          <thead>
            <tr className="border-b border-line bg-surface-2/60">
              <th scope="col" className="sticky left-0 bg-surface-2 px-4 py-3 text-left text-[11px] font-semibold uppercase tracking-[0.12em] text-muted">Permission</th>
              {roles.map((r) => (
                <th key={r.code} scope="col" className="px-3 py-3 text-center align-bottom text-[11px] font-semibold uppercase tracking-[0.08em] text-muted">
                  <span className="block">{r.name}</span>
                  <span className="mt-1 flex items-center justify-center gap-1 normal-case tracking-normal">
                    {r.custom && <Badge tone="info" dot={false}>Custom</Badge>}
                    <span className="font-normal">{r.users ?? 0} users</span>
                    {r.custom && r.assignable && <Can perm="roles.manage"><button type="button" className="rounded p-1 hover:bg-surface-3" onClick={() => setEditing(r)} aria-label={`Edit ${r.name}`}><Pencil className="size-3" /></button></Can>}
                  </span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {groups.data.map((g) => (
              <Fragment key={g.group}>
                <tr className="bg-surface-2/30"><th colSpan={roles.length + 1} scope="rowgroup" className="px-4 py-2 text-left text-xs font-bold text-ink">{g.group}</th></tr>
                {g.codes.map((p) => (
                  <tr key={p} className="border-t border-line">
                    <th scope="row" className="sticky left-0 bg-surface px-4 py-2 text-left font-normal">
                      <span className="block capitalize text-ink-2">{label(p)}</span>
                      <span className="font-mono text-[10.5px] text-muted">{p}</span>
                    </th>
                    {roles.map((r) => <td key={r.code} className="px-3 py-2 text-center">{r.permissions.includes(p) ? <Check className="mx-auto size-4 text-success" aria-label="Granted" /> : <span className="text-line-strong" aria-label="Not granted">·</span>}</td>)}
                  </tr>
                ))}
              </Fragment>
            ))}
          </tbody>
        </table>
      </div>
      {editing && <RoleDialog role={editing === 'new' ? undefined : editing} groups={groups.data} onClose={() => setEditing(null)} />}
    </>
  );
}

function RoleDialog({ role, groups, onClose }: { role?: Role; groups: Groups; onClose: () => void }) {
  const mine = useSession((s) => s.staff.profile?.permissions ?? []);
  const can = useCan();
  const [name, setName] = useState(role?.name ?? '');
  const [description, setDescription] = useState(role?.description ?? '');
  const [perms, setPerms] = useState<string[]>(role?.permissions ?? []);
  const data = { name: name.trim(), description: description.trim() || undefined, permissions: perms };
  const save = useAdminMutation<void>(() => (role ? { method: 'PATCH', url: `/roles/${role.id}`, data } : { method: 'POST', url: '/roles', data }), { invalidate: ['roles'], success: 'Role saved' });
  const remove = useAdminMutation<void>(() => ({ method: 'DELETE', url: `/roles/${role?.id}` }), { invalidate: ['roles'], success: 'Role deleted' });
  const toggle = (code: string, on: boolean) => setPerms((p) => (on ? [...new Set([...p, code])] : p.filter((x) => x !== code)));
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent size="xl">
        <DialogHeader>
          <DialogTitle>{role ? `Edit ${role.name}` : 'New custom role'}</DialogTitle>
          <DialogDescription>You can grant only permissions you hold yourself. Users with this role get the change at their next sign-in or token refresh (within 15 minutes).</DialogDescription>
        </DialogHeader>
        <div className="grid gap-4 sm:grid-cols-2">
          <FormField label="Role name" required><Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Catalogue editor" /></FormField>
          <FormField label="Description" optional><Input value={description} onChange={(e) => setDescription(e.target.value)} /></FormField>
        </div>
        <div className="mt-5 grid max-h-[50dvh] gap-4 overflow-y-auto sm:grid-cols-2">
          {groups.map((g) => (
            <fieldset key={g.group} className="rounded-lg border border-line p-3">
              <legend className="px-1 text-xs font-bold text-ink">{g.group}</legend>
              <div className="space-y-1.5">
                {g.codes.map((c) => (
                  <label key={c} className={`flex items-center gap-2 text-[13px] ${mine.includes(c) ? 'text-ink-2' : 'text-muted opacity-60'}`}>
                    <Checkbox checked={perms.includes(c)} disabled={!mine.includes(c)} onCheckedChange={(on) => toggle(c, on === true)} />
                    <span className="capitalize">{label(c)}</span>
                    <span className="font-mono text-[10.5px] text-muted">{c}</span>
                  </label>
                ))}
              </div>
            </fieldset>
          ))}
        </div>
        <DialogFooter>
          {role && can('roles.manage') && <Button variant="danger-outline" className="sm:mr-auto" loading={remove.isPending} onClick={async () => { await remove.mutateAsync(); onClose(); }}>Delete role</Button>}
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button disabled={name.trim().length < 2 || !perms.length} loading={save.isPending} onClick={async () => { await save.mutateAsync(); onClose(); }}>Save role</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
