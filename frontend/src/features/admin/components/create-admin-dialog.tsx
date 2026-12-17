import { useState } from 'react';
import { z } from 'zod';
import { errorMessage } from '@/api/errors';
import { FormField } from '@/components/common/form-field';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { AffixInput, Input } from '@/components/ui/input';
import { useSession } from '@/store/session.store';
import { useAdminMutation } from '../api';

export function useCanCreateAdmin() {
  const profile = useSession((s) => s.staff.profile);
  return !!profile && !profile.branchId && profile.permissions.includes('users.manage') && profile.roles.some((r) => r === 'TENANT_ADMIN' || r === 'SUPER_ADMIN');
}

export function CreateAdminDialog({ onClose }: { onClose: () => void }) {
  const [name, setName] = useState('');
  const [mobile, setMobile] = useState('');
  const [email, setEmail] = useState('');
  const save = useAdminMutation<void>(() => ({
    method: 'POST', url: '/users/admins', data: { name: name.trim(), mobile, email: email.trim().toLowerCase() },
  }), { invalidate: ['users', 'audit', 'audit-actors'], success: 'Admin created. They can now sign in with mobile OTP.', silent: true });
  const valid = name.trim().length >= 2 && /^[6-9]\d{9}$/.test(mobile) && z.string().email().safeParse(email.trim()).success;
  return (
    <Dialog open onOpenChange={(open) => !open && !save.isPending && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Create admin</DialogTitle>
          <DialogDescription>This admin will have full access to this store and its branches. They sign in with their own mobile number and OTP. Their changes are recorded under their name.</DialogDescription>
        </DialogHeader>
        <form onSubmit={async (e) => { e.preventDefault(); if (!valid || save.isPending) return; try { await save.mutateAsync(); onClose(); } catch { /* Error shown below. */ } }} className="space-y-4">
          <FormField label="Admin name" required><Input autoFocus autoComplete="name" maxLength={160} value={name} onChange={(e) => setName(e.target.value)} /></FormField>
          <FormField label="Mobile number" required hint="Used for OTP sign-in"><AffixInput prefix="+91" inputMode="tel" autoComplete="tel-national" maxLength={10} value={mobile} onChange={(e) => setMobile(e.target.value.replace(/\D/g, ''))} /></FormField>
          <FormField label="Email" required><Input type="email" autoComplete="email" maxLength={160} value={email} onChange={(e) => setEmail(e.target.value)} /></FormField>
          {save.error && <p role="alert" className="text-sm text-danger">{errorMessage(save.error)}</p>}
          <DialogFooter><Button type="button" variant="outline" disabled={save.isPending} onClick={onClose}>Cancel</Button><Button type="submit" disabled={!valid} loading={save.isPending}>Create admin</Button></DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
