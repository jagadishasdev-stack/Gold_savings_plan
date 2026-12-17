import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { CheckCircle2, MailCheck } from 'lucide-react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { publicApi, request } from '@/api/client';
import { ApiError, errorMessage } from '@/api/errors';
import { FormField } from '@/components/common/form-field';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { PASSWORD_HINT, PASSWORD_RULE } from '../password';


export function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const send = useMutation({
    mutationFn: () => request(publicApi, { method: 'POST', url: '/auth/admin/forgot-password', data: { email } }),
    onSuccess: () => setSent(true),
  });
  if (sent) {
    return (
      <div>
        <MailCheck className="size-10 text-brand-ink" strokeWidth={1.4} />
        <h1 className="mt-4 font-display text-[36px] font-semibold text-ink">Check your email</h1>
        <p className="mt-2 text-[15px] text-muted">If an account exists for <strong className="text-ink">{email}</strong>, we have sent a link to reset your password. The link works for 30 minutes.</p>
        <Button asChild variant="outline" className="mt-8"><Link to="/admin/login">Back to sign in</Link></Button>
      </div>
    );
  }
  return (
    <form noValidate onSubmit={(e) => { e.preventDefault(); if (/\S+@\S+\.\S+/.test(email)) send.mutate(); }}>
      <p className="eyebrow text-brand-ink">Store console</p>
      <h1 className="mt-3 font-display text-[36px] font-semibold leading-tight text-ink">Reset your password</h1>
      <p className="mt-2 text-[15px] text-muted">Enter the email address on your console account.</p>
      <FormField label="Email" className="mt-8" required>
        <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" autoFocus />
      </FormField>
      <Button type="submit" size="lg" block className="mt-6" loading={send.isPending} disabled={!/\S+@\S+\.\S+/.test(email)}>Send reset link</Button>
      <Link to="/admin/login" className="mt-5 block text-center text-sm font-semibold text-brand-ink hover:underline">Back to sign in</Link>
    </form>
  );
}

export function ResetPasswordPage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const token = params.get('token') ?? '';
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState<string>();
  const reset = useMutation({
    meta: { silent: true },
    mutationFn: () => request(publicApi, { method: 'POST', url: '/auth/admin/reset-password', data: { token, password } }),
    onError: (e) => setError(e instanceof ApiError && e.errors[0] ? e.errors[0].messages[0] : errorMessage(e)),
  });
  if (reset.isSuccess) {
    return (
      <div>
        <CheckCircle2 className="size-10 text-success" strokeWidth={1.4} />
        <h1 className="mt-4 font-display text-[36px] font-semibold text-ink">Password updated</h1>
        <p className="mt-2 text-[15px] text-muted">For your security, all your other sessions have been signed out.</p>
        <Button className="mt-8" onClick={() => navigate('/admin/login', { replace: true })}>Sign in</Button>
      </div>
    );
  }
  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        setError(undefined);
        if (!PASSWORD_RULE.test(password)) return setError(PASSWORD_HINT);
        if (password !== confirm) return setError('The passwords do not match');
        reset.mutate();
      }}
    >
      <p className="eyebrow text-brand-ink">Store console</p>
      <h1 className="mt-3 font-display text-[36px] font-semibold leading-tight text-ink">Choose a new password</h1>
      {!token && <p className="mt-4 text-sm text-danger">This link is incomplete. <Link to="/admin/forgot-password" className="underline">Request a new one</Link>.</p>}
      {error && <p role="alert" className="mt-4 rounded-lg bg-danger-soft px-4 py-3 text-sm text-danger">{error}</p>}
      <FormField label="New password" hint={PASSWORD_HINT} className="mt-8" required>
        <Input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" autoFocus />
      </FormField>
      <FormField label="Confirm password" className="mt-4" required>
        <Input type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="new-password" />
      </FormField>
      <Button type="submit" size="lg" block className="mt-6" loading={reset.isPending} disabled={!token}>Update password</Button>
    </form>
  );
}

export default ResetPasswordPage;
