import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { toast } from 'sonner';
import { request, staffApi } from '@/api/client';
import { ApiError, errorMessage } from '@/api/errors';
import { FormField } from '@/components/common/form-field';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { useSession } from '@/store/session.store';
import { PASSWORD_HINT, PASSWORD_RULE as RULE } from '../password';

export function ChangePasswordDialog({ open, onOpenChange, hasPassword }: { open: boolean; onOpenChange: (o: boolean) => void; hasPassword: boolean }) {
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState<string>();
  const change = useMutation({
    meta: { silent: true },
    mutationFn: () => request(staffApi, { method: 'POST', url: '/auth/admin/change-password', data: { currentPassword: hasPassword ? current : undefined, newPassword: next } }),
    onSuccess: () => {
      toast.success('Password updated');
      const s = useSession.getState();
      if (s.staff.profile && s.staff.accessToken) s.setSession('staff', s.staff.accessToken, { ...s.staff.profile, hasPassword: true });
      close();
    },
    onError: (e) => setError(e instanceof ApiError && e.errors[0] ? e.errors[0].messages[0] : errorMessage(e)),
  });
  const close = () => {
    setCurrent('');
    setNext('');
    setConfirm('');
    setError(undefined);
    onOpenChange(false);
  };
  return (
    <Dialog open={open} onOpenChange={(o) => (o ? onOpenChange(true) : close())}>
      <DialogContent size="sm">
        <DialogHeader>
          <DialogTitle>{hasPassword ? 'Change password' : 'Set a password'}</DialogTitle>
          <DialogDescription>{hasPassword ? 'Use a password you do not use anywhere else.' : 'Set a password to sign in with your email as well as with an OTP.'}</DialogDescription>
        </DialogHeader>
        <form
          id="change-password"
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            setError(undefined);
            if (!RULE.test(next)) return setError(PASSWORD_HINT);
            if (next !== confirm) return setError('The passwords do not match');
            change.mutate();
          }}
        >
          {error && <p role="alert" className="rounded-md bg-danger-soft px-3 py-2 text-sm text-danger">{error}</p>}
          {hasPassword && (
            <FormField label="Current password" required>
              <Input type="password" value={current} onChange={(e) => setCurrent(e.target.value)} autoComplete="current-password" />
            </FormField>
          )}
          <FormField label="New password" hint={PASSWORD_HINT} required>
            <Input type="password" value={next} onChange={(e) => setNext(e.target.value)} autoComplete="new-password" />
          </FormField>
          <FormField label="Confirm new password" required>
            <Input type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="new-password" />
          </FormField>
        </form>
        <DialogFooter>
          <Button variant="outline" onClick={close}>Cancel</Button>
          <Button type="submit" form="change-password" loading={change.isPending}>Save password</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
