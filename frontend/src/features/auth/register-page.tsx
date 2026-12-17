import { zodResolver } from '@hookform/resolvers/zod';
import { ArrowRight, BadgeCheck } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { ApiError, errorMessage } from '@/api/errors';
import { FormField } from '@/components/common/form-field';
import { Button } from '@/components/ui/button';
import { AffixInput, Input } from '@/components/ui/input';
import { useBranding } from '@/hooks/use-branding';
import { registerSchema, type RegisterValues } from '@/schemas/auth.schema';
import { useRegister } from './api';

/** "Join Us": only the name is required; email and PIN code stay optional. */
export default function RegisterPage() {
  const { state } = useLocation() as { state?: { registrationToken: string; mobile: string; next?: string } };
  const navigate = useNavigate();
  const { storeName } = useBranding();
  const register = useRegister();
  const form = useForm<RegisterValues>({ resolver: zodResolver(registerSchema), defaultValues: { fullName: '', email: '', pincode: '' } });

  if (!state?.registrationToken) return <Navigate to="/login" replace />;

  const submit = form.handleSubmit(async (values) => {
    try {
      await register.mutateAsync({ registrationToken: state.registrationToken, fullName: values.fullName, email: values.email || undefined, pincode: values.pincode || undefined });
      navigate(state.next ?? '/', { replace: true });
    } catch (e) {
      if (e instanceof ApiError && e.code === 'REGISTRATION_EXPIRED') navigate('/login', { replace: true });
      else if (e instanceof ApiError && e.errors.length) e.errors.forEach((fe) => form.setError(fe.field as keyof RegisterValues, { message: fe.messages[0] }));
      else form.setError('root', { message: errorMessage(e) });
    }
  });

  const { errors } = form.formState;
  return (
    <form onSubmit={submit} noValidate>
      <p className="eyebrow text-brand-ink">New member</p>
      <h1 className="mt-2 font-display text-[40px] font-semibold leading-[1.05] text-ink">Join Us</h1>
      <p className="mt-2 text-[15px] leading-relaxed text-muted">Create your {storeName} savings account. It takes less than a minute.</p>

      {errors.root && (
        <p role="alert" className="mt-5 rounded-lg bg-danger-soft px-4 py-3 text-sm text-danger">
          {errors.root.message}
        </p>
      )}

      <div className="mt-7 space-y-5">
        <FormField label="Full name" required error={errors.fullName?.message}>
          <Input autoComplete="name" placeholder="As on your ID" autoFocus {...form.register('fullName')} />
        </FormField>
        <FormField label="Mobile number" required hint={<span className="inline-flex items-center gap-1 text-success"><BadgeCheck className="size-3.5" /> Verified</span>}>
          <AffixInput prefix="+91" value={state.mobile} readOnly disabled />
        </FormField>
        <FormField label="Email" optional error={errors.email?.message}>
          <Input type="email" autoComplete="email" placeholder="you@example.com" {...form.register('email')} />
        </FormField>
        <FormField label="PIN code" optional error={errors.pincode?.message}>
          <Input inputMode="numeric" autoComplete="postal-code" maxLength={6} placeholder="560001" {...form.register('pincode')} />
        </FormField>
      </div>

      <Button type="submit" size="lg" block className="mt-7" loading={register.isPending}>
        Create account <ArrowRight />
      </Button>
      <p className="mt-5 text-center text-xs leading-relaxed text-muted">By continuing you agree to our Terms & Conditions and Privacy Policy.</p>
    </form>
  );
}
