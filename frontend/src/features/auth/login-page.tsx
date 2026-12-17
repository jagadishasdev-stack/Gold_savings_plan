import { useNavigate, useSearchParams } from 'react-router-dom';
import { useBranding } from '@/hooks/use-branding';
import { OtpLoginFlow } from './otp-login-flow';

export default function LoginPage() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const { storeName } = useBranding();
  const next = params.get('next');
  const safeNext = next && next.startsWith('/') && !next.startsWith('//') ? next : '/';
  return (
    <OtpLoginFlow
      audience="CUSTOMER"
      title="Welcome Back"
      subtitle={`Sign in to your ${storeName} gold savings with your mobile number.`}
      onAuthenticated={() => navigate(safeNext, { replace: true })}
      onRegistrationRequired={(registrationToken, mobile) => navigate('/register', { state: { registrationToken, mobile, next: safeNext } })}
    />
  );
}
