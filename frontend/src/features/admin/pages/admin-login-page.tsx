import { useState } from 'react';
import { AlertCircle, Eye, EyeOff, KeyRound, LockKeyhole, Smartphone } from 'lucide-react';
import { useMutation } from '@tanstack/react-query';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { publicApi, request } from '@/api/client';
import { ApiError, errorMessage } from '@/api/errors';
import { FormField } from '@/components/common/form-field';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/controls';
import { Input } from '@/components/ui/input';
import { OtpLoginFlow } from '@/features/auth/otp-login-flow';
import { useBranding } from '@/hooks/use-branding';
import { useSession } from '@/store/session.store';
import type { StaffProfile } from '@/types/api';

export default function AdminLoginPage() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const { storeName } = useBranding();
  const [mode, setMode] = useState<'password' | 'otp'>('otp');
  const next = params.get('next');
  const done = () => navigate(next?.startsWith('/admin') ? next : '/admin', { replace: true });
  const idle = params.get('reason') === 'idle';

  return (
    <div>
      {idle && (
        <p role="status" className="mb-6 rounded-lg border border-warning/30 bg-warning-soft px-4 py-3 text-sm text-warning">
          You were signed out after a period of inactivity. Please sign in again.
        </p>
      )}
      {mode === 'password' ? (
        <PasswordLogin storeName={storeName} onDone={done} />
      ) : (
        <OtpLoginFlow audience="STAFF" title="Store console" subtitle={`Sign in to manage ${storeName} with a one-time password.`} onAuthenticated={done} />
      )}
      <div className="mt-6 flex items-center gap-3 text-xs text-muted">
        <span className="h-px flex-1 bg-line" /> or <span className="h-px flex-1 bg-line" />
      </div>
      <Button variant="outline" block className="mt-4" onClick={() => setMode(mode === 'password' ? 'otp' : 'password')}>
        {mode === 'password' ? (
          <>
            <Smartphone /> Sign in with mobile OTP
          </>
        ) : (
          <>
            <KeyRound /> Sign in with email & password
          </>
        )}
      </Button>
    </div>
  );
}

function PasswordLogin({ storeName, onDone }: { storeName: string; onDone: () => void }) {
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [remember, setRemember] = useState(false);
  const [show, setShow] = useState(false);
  const [error, setError] = useState<string>();
  const login = useMutation({
    meta: { silent: true },
    mutationFn: () => request<{ accessToken: string; profile: StaffProfile }>(publicApi, { method: 'POST', url: '/auth/admin/login', data: { identifier, password, rememberMe: remember } }),
    onSuccess: (r) => {
      useSession.getState().setSession('staff', r.accessToken, r.profile);
      onDone();
    },
    onError: (e) => {
      setPassword('');
      if (e instanceof ApiError && e.code === 'ACCOUNT_LOCKED') {
        const mins = Math.ceil(Number(e.details?.retryAfter ?? 900) / 60);
        setError(`Too many failed attempts. Try again in ${mins} minute${mins > 1 ? 's' : ''}, or reset your password.`);
      } else setError(errorMessage(e));
    },
  });

  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        setError(undefined);
        if (identifier.trim().length < 3 || !password) return setError('Enter your email (or username) and password.');
        login.mutate();
      }}
    >
      <p className="eyebrow flex items-center gap-2 text-brand-ink">
        <span className="h-px w-6 bg-brand" aria-hidden /> Admin sign in
      </p>
      <h1 className="mt-3 font-display text-[38px] font-semibold leading-[1.05] text-ink sm:text-[42px]">Store console</h1>
      <p className="mt-2 text-[15px] leading-relaxed text-muted">Manage {storeName}: savings, payments, jewellery, orders and the customer app.</p>

      {error && (
        <div role="alert" className="mt-6 flex items-start gap-3 rounded-lg border border-danger/20 bg-danger-soft px-4 py-3 text-sm text-danger">
          <AlertCircle className="mt-0.5 size-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <FormField label="Email or username" className="mt-8" required>
        <Input value={identifier} onChange={(e) => setIdentifier(e.target.value)} autoComplete="username" autoFocus placeholder="you@store.com" />
      </FormField>
      <div className="relative mt-4">
        <FormField label="Password" required>
          <Input type={show ? 'text' : 'password'} value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" className="pr-11" />
        </FormField>
        {/* Sits over the input's right edge; kept outside FormField so the label targets the input itself. */}
        <button type="button" onClick={() => setShow((s) => !s)} className="absolute bottom-1 right-2 rounded-full p-2 text-muted hover:text-ink" aria-label={show ? 'Hide password' : 'Show password'}>
          {show ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
        </button>
      </div>
      <div className="mt-4 flex items-center justify-between">
        <label className="flex items-center gap-2 text-sm text-ink-2">
          <Checkbox checked={remember} onCheckedChange={(v) => setRemember(v === true)} /> Remember me for 30 days
        </label>
        <Link to="/admin/forgot-password" className="text-sm font-semibold text-brand-ink hover:underline">
          Forgot password?
        </Link>
      </div>
      <Button type="submit" size="lg" block className="btn-shine mt-6" loading={login.isPending}>
        <LockKeyhole /> Sign in
      </Button>
      <p className="mt-4 text-xs leading-relaxed text-muted">For your security the console signs out after a period of inactivity. Never share your password; the store will never ask for it.</p>
    </form>
  );
}
