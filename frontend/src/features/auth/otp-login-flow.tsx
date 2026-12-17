import { useState } from 'react';
import { AnimatePresence, motion, type Variants } from 'framer-motion';
import { AlertCircle, ArrowRight, KeyRound, PencilLine, ShieldCheck } from 'lucide-react';
import { ApiError, errorMessage } from '@/api/errors';
import { FormField } from '@/components/common/form-field';
import { OTPInput } from '@/components/common/otp-input';
import { Button } from '@/components/ui/button';
import { AffixInput } from '@/components/ui/input';
import { useCountdown } from '@/hooks/use-utils';
import type { SendOtpResult, VerifyOtpResult } from '@/types/api';
import { maskMobile } from '@/utils/format';
import { useSendOtp, useVerifyOtp } from './api';

const MOBILE_RE = /^[6-9]\d{9}$/;

const stagger: Variants = { hidden: {}, show: { transition: { staggerChildren: 0.07, delayChildren: 0.15 } } };
const rise: Variants = { hidden: { opacity: 0, y: 12 }, show: { opacity: 1, y: 0, transition: { duration: 0.55, ease: [0.22, 1, 0.36, 1] as const } } };

interface Props {
  audience: 'CUSTOMER' | 'STAFF';
  title: string;
  subtitle: string;
  onAuthenticated: () => void;
  onRegistrationRequired?: (token: string, mobile: string) => void;
}

/**
 * Two-step passwordless sign-in: mobile number → 6-digit OTP. Handles invalid,
 * expired and rate-limited codes, resend countdowns, blocked accounts and
 * network failures with specific, calm messages.
 */
export function OtpLoginFlow({ audience, title, subtitle, onAuthenticated, onRegistrationRequired }: Props) {
  const [step, setStep] = useState<'mobile' | 'otp'>('mobile');
  const [mobile, setMobile] = useState('');
  const [mobileError, setMobileError] = useState<string>();
  const [otp, setOtp] = useState('');
  const [otpError, setOtpError] = useState<string>();
  const [banner, setBanner] = useState<string>();
  const [sent, setSent] = useState<SendOtpResult>();
  const [resendAt, setResendAt] = useState<number | null>(null);
  const [mustResend, setMustResend] = useState(false);
  const wait = useCountdown(resendAt);

  const sendOtp = useSendOtp();
  const verifyOtp = useVerifyOtp();

  const send = async (isResend = false) => {
    setBanner(undefined);
    setOtpError(undefined);
    if (!MOBILE_RE.test(mobile)) {
      setMobileError('Enter a valid 10-digit mobile number');
      return;
    }
    setMobileError(undefined);
    try {
      const res = await sendOtp.mutateAsync({ mobile, audience });
      setSent(res);
      setResendAt(Date.now() + res.resendAfterSeconds * 1000);
      setMustResend(false);
      setOtp('');
      setStep('otp');
    } catch (e) {
      if (e instanceof ApiError && e.code === 'OTP_RESEND_COOLDOWN') {
        setResendAt(Date.now() + Number(e.details?.retryAfter ?? 30) * 1000);
        if (!isResend) setStep('otp');
        return;
      }
      if (e instanceof ApiError && (e.code === 'VALIDATION_ERROR' || e.code === 'INVALID_MOBILE')) setMobileError(e.errors[0]?.messages[0] ?? e.message);
      else setBanner(errorMessage(e));
    }
  };

  const verify = async (code = otp) => {
    if (code.length !== 6) {
      setOtpError('Enter the 6-digit OTP');
      return;
    }
    setOtpError(undefined);
    setBanner(undefined);
    try {
      const res: VerifyOtpResult = await verifyOtp.mutateAsync({ mobile, otp: code, audience });
      if (res.status === 'REGISTRATION_REQUIRED') onRegistrationRequired?.(res.registrationToken, res.mobile);
      else onAuthenticated();
    } catch (e) {
      setOtp('');
      if (!(e instanceof ApiError)) return setBanner(errorMessage(e));
      switch (e.code) {
        case 'OTP_INVALID':
          setOtpError(e.message);
          break;
        case 'OTP_EXPIRED':
        case 'OTP_NOT_REQUESTED':
          setMustResend(true);
          setOtpError(e.code === 'OTP_EXPIRED' ? 'This OTP has expired. Please request a new one.' : 'Please request a new OTP.');
          setResendAt(null);
          break;
        case 'OTP_TOO_MANY_ATTEMPTS':
          setMustResend(true);
          setResendAt(null);
          setOtpError('Too many incorrect attempts. Please request a new OTP.');
          break;
        default:
          setBanner(e.message);
      }
    }
  };

  return (
    <div>
      <AnimatePresence mode="wait" initial={false}>
        {step === 'mobile' ? (
          <motion.form
            key="mobile"
            variants={stagger}
            initial="hidden"
            animate="show"
            exit={{ opacity: 0, x: -16, transition: { duration: 0.2 } }}
            onSubmit={(e) => {
              e.preventDefault();
              void send();
            }}
            noValidate
          >
            <motion.p variants={rise} className="eyebrow flex items-center gap-2 text-brand-ink">
              <span className="h-px w-6 bg-brand" aria-hidden />
              {audience === 'STAFF' ? 'Staff sign in' : 'Sign in'}
            </motion.p>
            <motion.h1 variants={rise} className="mt-3 font-display text-[38px] font-semibold leading-[1.05] text-ink sm:text-[42px]">
              {title}
            </motion.h1>
            <motion.p variants={rise} className="mt-2 text-[15px] leading-relaxed text-muted">
              {subtitle}
            </motion.p>

            {banner && <Banner message={banner} />}

            <motion.div variants={rise}>
            <FormField label="Mobile number" error={mobileError} className="mt-8" required>
              <AffixInput
                prefix="+91"
                type="tel"
                inputMode="numeric"
                autoComplete="tel-national"
                placeholder="98765 43210"
                autoFocus
                maxLength={10}
                value={mobile}
                onChange={(e) => {
                  setMobile(e.target.value.replace(/\D/g, '').slice(0, 10));
                  setMobileError(undefined);
                }}
              />
            </FormField>
            </motion.div>

            <motion.div variants={rise}>
              <Button type="submit" size="lg" block className="btn-shine group mt-6" loading={sendOtp.isPending}>
                Continue <ArrowRight className="transition-transform duration-300 group-hover:translate-x-1" />
              </Button>
            </motion.div>
            <motion.p variants={rise} className="mt-6 flex items-start gap-2 text-xs leading-relaxed text-muted">
              <ShieldCheck className="mt-px size-4 shrink-0 text-brand-ink" />
              We&apos;ll send a one-time password by SMS. We never ask for passwords, card PINs or OTPs over the phone.
            </motion.p>
          </motion.form>
        ) : (
          <motion.form
            key="otp"
            initial={{ opacity: 0, x: 12 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: 12 }}
            transition={{ duration: 0.25 }}
            onSubmit={(e) => {
              e.preventDefault();
              void verify();
            }}
            noValidate
          >
            <motion.span
              initial={{ scale: 0.6, opacity: 0, rotate: -20 }}
              animate={{ scale: 1, opacity: 1, rotate: 0 }}
              transition={{ type: 'spring', stiffness: 260, damping: 18 }}
              className="relative flex size-12 items-center justify-center rounded-full bg-brand-soft text-brand-ink"
            >
              <span className="absolute inset-0 animate-ping rounded-full border border-brand/30 [animation-iteration-count:2]" aria-hidden />
              <KeyRound className="size-5" strokeWidth={1.6} />
            </motion.span>
            <h1 className="mt-5 font-display text-[40px] font-semibold leading-[1.05] text-ink">Enter OTP</h1>
            <p className="mt-2 text-[15px] text-muted">
              Sent to <span className="font-semibold text-ink tabular">{maskMobile(mobile)}</span>
              <button
                type="button"
                className="ml-2 inline-flex items-center gap-1 text-[13px] font-semibold text-brand-ink hover:underline"
                onClick={() => {
                  setStep('mobile');
                  setOtp('');
                  setOtpError(undefined);
                  setBanner(undefined);
                }}
              >
                <PencilLine className="size-3.5" /> Change
              </button>
            </p>

            {banner && <Banner message={banner} />}

            <div className="mt-8" key={otpError ? `err-${otpError}` : 'ok'} style={otpError ? { animation: 'shake 0.45s ease-in-out' } : undefined}>
              <OTPInput value={otp} onChange={(v) => { setOtp(v); setOtpError(undefined); }} onComplete={(v) => !mustResend && void verify(v)} invalid={!!otpError} disabled={verifyOtp.isPending || mustResend} autoFocus />
              <p role="alert" className="mt-3 min-h-5 text-[13px] font-medium text-danger">
                {otpError}
              </p>
              {sent?.devOtp && (
                <p className="mt-1 rounded-md border border-dashed border-warning/50 bg-warning-soft px-3 py-2 text-xs text-warning">
                  Development mode · OTP <span className="font-mono font-bold tracking-widest">{sent.devOtp}</span>
                </p>
              )}
            </div>

            <Button type="submit" size="lg" block className="btn-shine mt-5" loading={verifyOtp.isPending} disabled={mustResend || otp.length !== 6}>
              Verify OTP
            </Button>

            <div className="mt-5 text-center text-sm text-muted">
              {wait > 0 ? (
                <span>
                  Resend OTP in <span className="font-semibold text-ink tabular">0:{String(wait).padStart(2, '0')}</span>
                </span>
              ) : (
                <button type="button" onClick={() => void send(true)} className="font-semibold text-brand-ink hover:underline disabled:opacity-50" disabled={sendOtp.isPending}>
                  {sendOtp.isPending ? 'Sending…' : 'Resend OTP'}
                </button>
              )}
            </div>
          </motion.form>
        )}
      </AnimatePresence>
    </div>
  );
}

function Banner({ message }: { message: string }) {
  return (
    <div role="alert" className="mt-6 flex items-start gap-3 rounded-lg border border-danger/20 bg-danger-soft px-4 py-3 text-sm text-danger">
      <AlertCircle className="mt-0.5 size-4 shrink-0" />
      <span>{message}</span>
    </div>
  );
}
