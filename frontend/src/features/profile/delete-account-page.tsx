import { useState } from 'react';
import { AlertTriangle, CheckCircle2 } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { logout } from '@/api/client';
import { ApiError, errorMessage } from '@/api/errors';
import { FormField } from '@/components/common/form-field';
import { OTPInput } from '@/components/common/otp-input';
import { PageHeader } from '@/components/common/page';
import { CardSkeleton, EmptyState, ErrorState } from '@/components/common/states';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input, Textarea } from '@/components/ui/input';
import { formatMoney } from '@/utils/format';
import { useDeleteAccount, useDeletionOtp, useDeletionPreview } from './api';

/** Three-step confirmation: understand the consequences → type DELETE → verify OTP. */
export default function DeleteAccountPage() {
  const preview = useDeletionPreview();
  const sendOtp = useDeletionOtp();
  const del = useDeleteAccount();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [step, setStep] = useState<'info' | 'confirm' | 'otp' | 'done'>('info');
  const [typed, setTyped] = useState('');
  const [reason, setReason] = useState('');
  const [otp, setOtp] = useState('');
  const [devOtp, setDevOtp] = useState<string>();
  const [error, setError] = useState<string>();
  const [result, setResult] = useState<{ deleted: boolean }>();

  const requestOtp = async () => {
    setError(undefined);
    try {
      const r = await sendOtp.mutateAsync();
      setDevOtp(r.devOtp);
      setStep('otp');
    } catch (e) {
      setError(errorMessage(e));
    }
  };

  const confirm = async () => {
    setError(undefined);
    try {
      const r = await del.mutateAsync({ otp, reason: reason || undefined });
      setResult(r);
      setStep('done');
      if (r.deleted) {
        await logout('customer');
        qc.clear();
      }
    } catch (e) {
      setOtp('');
      setError(e instanceof ApiError ? e.message : errorMessage(e));
    }
  };

  if (preview.isPending) return <CardSkeleton className="mx-auto max-w-xl" />;
  if (preview.isError) return <ErrorState error={preview.error} onRetry={() => preview.refetch()} />;

  if (step === 'done') {
    return (
      <EmptyState
        icon={CheckCircle2}
        title={result?.deleted ? 'Your account has been deleted' : 'Deletion request received'}
        description={result?.deleted ? 'Your personal details have been removed. Thank you for saving with us.' : 'Our team will contact you to close or redeem your active plans, then complete the deletion.'}
        action={<Button onClick={() => navigate(result?.deleted ? '/login' : '/profile', { replace: true })}>{result?.deleted ? 'Done' : 'Back to profile'}</Button>}
      />
    );
  }

  return (
    <div className="mx-auto max-w-xl">
      <PageHeader back="/profile" title="Delete account" />
      <Card className="p-6 sm:p-8">
        <div className="flex gap-4 rounded-xl border border-danger/20 bg-danger-soft p-4 text-sm text-danger">
          <AlertTriangle className="size-5 shrink-0" />
          <div>
            <p className="font-semibold">{preview.data.immediate ? 'This cannot be undone' : 'You have active savings'}</p>
            <p className="mt-1 leading-relaxed">{preview.data.message}</p>
            {!preview.data.immediate && (
              <p className="mt-2 font-semibold">
                {preview.data.openPlans} active plan{preview.data.openPlans === 1 ? '' : 's'} · Balance {formatMoney(preview.data.savingsBalance)}
              </p>
            )}
          </div>
        </div>

        {step === 'info' && (
          <>
            <ul className="mt-6 space-y-2 text-sm leading-relaxed text-ink-2">
              <li>· Your name, email, PIN code and photo will be removed.</li>
              <li>· Receipts and ledger entries are retained, as required for financial records.</li>
              <li>· You will be signed out of all devices.</li>
            </ul>
            <FormField label="Why are you leaving?" optional className="mt-6">
              <Textarea value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} rows={3} />
            </FormField>
            <div className="mt-6 flex gap-3">
              <Button variant="danger-outline" onClick={() => setStep('confirm')}>
                Continue
              </Button>
              <Button variant="ghost" onClick={() => navigate('/profile')}>
                Keep my account
              </Button>
            </div>
          </>
        )}

        {step === 'confirm' && (
          <>
            <FormField label={<>Type <span className="font-mono font-bold">DELETE</span> to confirm</>} className="mt-6">
              <Input value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" autoCapitalize="characters" />
            </FormField>
            {error && <p role="alert" className="mt-3 text-sm text-danger">{error}</p>}
            <div className="mt-6 flex gap-3">
              <Button variant="danger" disabled={typed !== 'DELETE'} loading={sendOtp.isPending} onClick={() => void requestOtp()}>
                Send verification OTP
              </Button>
              <Button variant="ghost" onClick={() => setStep('info')}>
                Back
              </Button>
            </div>
          </>
        )}

        {step === 'otp' && (
          <>
            <p className="mt-6 text-sm text-muted">Enter the OTP sent to your registered mobile number.</p>
            <div className="mt-4">
              <OTPInput value={otp} onChange={setOtp} invalid={!!error} autoFocus />
            </div>
            {devOtp && <p className="mt-3 text-xs text-warning">Development OTP: <span className="font-mono font-bold">{devOtp}</span></p>}
            {error && <p role="alert" className="mt-3 text-sm text-danger">{error}</p>}
            <div className="mt-6 flex gap-3">
              <Button variant="danger" disabled={otp.length !== 6} loading={del.isPending} onClick={() => void confirm()}>
                {preview.data.immediate ? 'Delete my account' : 'Request deletion'}
              </Button>
              <Button variant="ghost" onClick={() => void requestOtp()} disabled={sendOtp.isPending}>
                Resend OTP
              </Button>
            </div>
          </>
        )}
      </Card>
    </div>
  );
}
