import { useState } from 'react';
import { AlertCircle, Store, Truck } from 'lucide-react';
import { Link, Navigate } from 'react-router-dom';
import { ApiError, errorMessage } from '@/api/errors';
import { Amount } from '@/components/common/amount';
import { FormField } from '@/components/common/form-field';
import { InfoRow, PageHeader } from '@/components/common/page';
import { CardSkeleton, ErrorState } from '@/components/common/states';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input, Textarea } from '@/components/ui/input';
import { useBranding } from '@/hooks/use-branding';
import { useSession } from '@/store/session.store';
import { cn } from '@/utils/cn';
import { useCart, useCheckout, useCouponCheck, type CheckoutInput, type CouponPreview } from './api';

type Address = NonNullable<CheckoutInput['address']>;
const EMPTY: Address = { fullName: '', mobile: '', line1: '', line2: '', landmark: '', city: '', state: '', pincode: '' };

export default function CheckoutPage() {
  const cart = useCart();
  const checkout = useCheckout();
  const { branches } = useBranding();
  const profile = useSession((s) => s.customer.profile);
  const [fulfilment, setFulfilment] = useState<'PICKUP' | 'DELIVERY'>('PICKUP');
  const [branchId, setBranchId] = useState<string>('');
  const [address, setAddress] = useState<Address>({ ...EMPTY, fullName: profile?.fullName ?? '', mobile: profile?.mobile ?? '', pincode: profile?.pincode ?? '' });
  const [notes, setNotes] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [banner, setBanner] = useState<string>();
  const [code, setCode] = useState('');
  const [coupon, setCoupon] = useState<CouponPreview | null>(null);
  const couponCheck = useCouponCheck();
  const [placedOrderId, setPlacedOrderId] = useState<string>();

  if (placedOrderId) return <Navigate to={`/orders/${placedOrderId}?placed=1`} replace />;
  if (cart.isPending) return <CardSkeleton />;
  if (cart.isError) return <ErrorState error={cart.error} onRetry={() => cart.refetch()} />;
  // A cart refetch can land empty while the order request is still in flight; only an idle checkout redirects.
  if (!cart.data.items.length && !checkout.isPending && !checkout.isSuccess) return <Navigate to="/cart" replace />;
  const blocked = cart.data.items.some((i) => !i.available);
  const pickupBranch = branchId || branches[0]?.id || '';

  const set = (k: keyof Address) => (e: React.ChangeEvent<HTMLInputElement>) => {
    setAddress((a) => ({ ...a, [k]: e.target.value }));
    setErrors((x) => ({ ...x, [k]: '' }));
  };

  const validate = () => {
    if (fulfilment === 'PICKUP') return {};
    const e: Record<string, string> = {};
    if (address.fullName.trim().length < 2) e.fullName = 'Enter the recipient’s name';
    if (!/^[6-9]\d{9}$/.test(address.mobile.replace(/\D/g, '').slice(-10))) e.mobile = 'Enter a valid 10-digit mobile number';
    if (address.line1.trim().length < 3) e.line1 = 'Enter the address';
    if (address.city.trim().length < 2) e.city = 'Enter the city';
    if (address.state.trim().length < 2) e.state = 'Enter the state';
    if (!/^[1-9]\d{5}$/.test(address.pincode)) e.pincode = 'Enter a valid 6-digit PIN code';
    return e;
  };

  const place = async () => {
    const e = validate();
    setErrors(e);
    setBanner(undefined);
    if (Object.keys(e).length) return;
    try {
      const order = await checkout.mutateAsync({
        fulfilment,
        notes: notes.trim() || undefined,
        couponCode: coupon?.code,
        ...(fulfilment === 'PICKUP' ? { branchId: pickupBranch || undefined } : { address: { ...address, mobile: address.mobile.replace(/\D/g, '').slice(-10), line2: address.line2 || undefined, landmark: address.landmark || undefined } }),
      });
      setPlacedOrderId(order.id);
    } catch (err) {
      if (err instanceof ApiError && ['PRODUCT_UNAVAILABLE', 'INSUFFICIENT_STOCK', 'CART_EMPTY'].includes(err.code)) void cart.refetch();
      if (err instanceof ApiError && err.code === 'COUPON_INVALID') setCoupon(null);
      setBanner(errorMessage(err));
    }
  };

  return (
    <>
      <PageHeader back="/cart" eyebrow="Checkout" title="Place your order" description="Reserve these pieces now and pay at the showroom. Our team will confirm your order shortly." />
      <div className="grid gap-8 lg:grid-cols-[1fr_360px]">
        <div className="space-y-6">
          {banner && (
            <div role="alert" className="flex items-start gap-3 rounded-lg border border-danger/20 bg-danger-soft px-4 py-3 text-sm text-danger">
              <AlertCircle className="mt-0.5 size-4 shrink-0" /> <span>{banner} <Link to="/cart" className="font-semibold underline">Review cart</Link></span>
            </div>
          )}
          <fieldset>
            <legend className="mb-3 font-display text-xl font-semibold text-ink">How would you like to receive it?</legend>
            <div className="grid gap-3 sm:grid-cols-2">
              {[
                { v: 'PICKUP' as const, icon: Store, title: 'Pick up at showroom', body: 'Try it on, pay and collect at your chosen showroom.' },
                { v: 'DELIVERY' as const, icon: Truck, title: 'Home delivery', body: 'Insured delivery. Our team will confirm charges and timing.' },
              ].map((o) => (
                <label key={o.v} className={cn('flex cursor-pointer gap-3 rounded-xl border p-4 transition-colors', fulfilment === o.v ? 'border-brand bg-brand-soft/40' : 'border-line bg-surface hover:border-line-strong')}>
                  <input type="radio" name="fulfilment" value={o.v} checked={fulfilment === o.v} onChange={() => setFulfilment(o.v)} className="sr-only" />
                  <o.icon className="mt-0.5 size-5 shrink-0 text-brand-ink" strokeWidth={1.6} />
                  <span>
                    <span className="block font-semibold text-ink">{o.title}</span>
                    <span className="mt-0.5 block text-xs text-muted">{o.body}</span>
                  </span>
                </label>
              ))}
            </div>
          </fieldset>

          {fulfilment === 'PICKUP' ? (
            <fieldset>
              <legend className="mb-3 text-sm font-semibold text-ink">Showroom</legend>
              <div className="space-y-2">
                {branches.map((b) => (
                  <label key={b.id} className={cn('flex cursor-pointer items-start gap-3 rounded-lg border p-3.5', pickupBranch === b.id ? 'border-brand bg-brand-soft/30' : 'border-line bg-surface')}>
                    <input type="radio" name="branch" className="mt-1 accent-[var(--brand)]" checked={pickupBranch === b.id} onChange={() => setBranchId(b.id)} />
                    <span>
                      <span className="block font-semibold text-ink">{b.name}</span>
                      <span className="block text-xs text-muted">{b.address}, {b.city}{b.openingHours ? ` · ${b.openingHours}` : ''}</span>
                    </span>
                  </label>
                ))}
              </div>
            </fieldset>
          ) : (
            <Card className="grid gap-4 p-5 sm:grid-cols-2">
              <FormField label="Full name" required error={errors.fullName}><Input value={address.fullName} onChange={set('fullName')} autoComplete="name" /></FormField>
              <FormField label="Mobile" required error={errors.mobile}><Input value={address.mobile} onChange={set('mobile')} inputMode="numeric" autoComplete="tel-national" /></FormField>
              <FormField label="Address" required error={errors.line1} className="sm:col-span-2"><Input value={address.line1} onChange={set('line1')} autoComplete="address-line1" /></FormField>
              <FormField label="Area / street" optional><Input value={address.line2} onChange={set('line2')} autoComplete="address-line2" /></FormField>
              <FormField label="Landmark" optional><Input value={address.landmark} onChange={set('landmark')} /></FormField>
              <FormField label="City" required error={errors.city}><Input value={address.city} onChange={set('city')} autoComplete="address-level2" /></FormField>
              <FormField label="State" required error={errors.state}><Input value={address.state} onChange={set('state')} autoComplete="address-level1" /></FormField>
              <FormField label="PIN code" required error={errors.pincode}><Input value={address.pincode} onChange={set('pincode')} inputMode="numeric" maxLength={6} autoComplete="postal-code" /></FormField>
            </Card>
          )}

          <FormField label="Notes for the showroom" optional>
            <Textarea value={notes} onChange={(e) => setNotes(e.target.value.slice(0, 500))} rows={3} placeholder="Preferred pickup time, size questions…" />
          </FormField>
        </div>

        <aside>
          <Card className="sticky top-24 p-5 sm:p-6">
            <h2 className="font-display text-xl font-semibold text-ink">Summary</h2>
            <ul className="mt-4 space-y-3">
              {cart.data.items.map((l) => (
                <li key={l.id} className="flex gap-3 text-sm">
                  <span className="size-12 shrink-0 overflow-hidden rounded-md bg-surface-2">{l.product.imageUrl && <img src={l.product.imageUrl} alt="" className="size-full object-cover" />}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold text-ink">{l.product.name}</span>
                    <span className="text-xs text-muted">{l.variant?.name ? `${l.variant.name} · ` : ''}Qty {l.quantity}</span>
                    {!l.available && <span className="block text-xs font-semibold text-danger">{l.message}</span>}
                  </span>
                  <Amount value={l.lineTotal} />
                </li>
              ))}
            </ul>
            <dl className="mt-4 divide-y divide-line border-t border-line">
              <InfoRow label="Subtotal" value={<Amount value={cart.data.subtotal} />} />
              {Number(cart.data.discount) > 0 && <InfoRow label="Offers" value={<Amount value={cart.data.discount} sign="−" className="text-success" />} />}
              {coupon && <InfoRow label={`Coupon ${coupon.code}`} value={<Amount value={coupon.discount} sign="−" className="text-success" />} />}
              <InfoRow label="Payable at showroom" value={<Amount value={coupon?.total ?? cart.data.total} className="text-lg" />} strong />
            </dl>
            <form
              className="mt-4 flex gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                if (coupon) { setCoupon(null); setCode(''); couponCheck.reset(); return; }
                couponCheck.mutate(code, { onSuccess: setCoupon });
              }}
            >
              <Input aria-label="Coupon code" placeholder="Coupon code" value={coupon?.code ?? code} disabled={!!coupon} onChange={(e) => setCode(e.target.value.toUpperCase())} maxLength={40} className="uppercase" />
              <Button type="submit" variant="outline" loading={couponCheck.isPending} disabled={!coupon && code.trim().length < 3}>{coupon ? 'Remove' : 'Apply'}</Button>
            </form>
            {couponCheck.error && !coupon && <p role="alert" className="mt-1 text-xs text-danger">{errorMessage(couponCheck.error)}</p>}
            {coupon && <p className="mt-1 text-xs text-success">{coupon.description}</p>}
            <Button size="lg" block className="mt-4" onClick={() => void place()} loading={checkout.isPending} disabled={blocked}>
              Place order
            </Button>
            {blocked && <p className="mt-2 text-xs font-medium text-danger">Some items are unavailable. Update your cart to continue.</p>}
            <p className="mt-3 text-[11.5px] leading-relaxed text-muted">
              By placing this order you agree to our <Link to="/profile/policies/terms" className="underline">terms</Link> and{' '}
              <Link to="/profile/policies/cancellation" className="underline">cancellation policy</Link>. Final billing uses the gold rate on the day of purchase.
            </p>
          </Card>
        </aside>
      </div>
    </>
  );
}
