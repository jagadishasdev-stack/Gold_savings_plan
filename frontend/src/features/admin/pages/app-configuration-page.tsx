import { useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { request, staffApi } from '@/api/client';
import { FormField } from '@/components/common/form-field';
import { PageHeader } from '@/components/common/page';
import { CardSkeleton, ErrorState } from '@/components/common/states';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/controls';
import { Input } from '@/components/ui/input';
import { PAYMENT_METHOD_LABEL } from '@/constants/status';
import { useBranding } from '@/hooks/use-branding';
import { useCan } from '@/routes/guards';
import { toast } from 'sonner';
import { useAdminGet } from '../api';
import { SimpleSelect } from '../components/branch-select';
import { Branding, type SettingsData } from './settings-page';

const ONLINE_METHODS = ['UPI', 'CARD', 'NET_BANKING', 'WALLET'];

/**
 * Central App Configuration: store identity, contact details, theme and the
 * behaviour of the customer app. Features, navigation, homepage, banners, offers
 * and policies have their own pages (linked below).
 */
export default function AppConfigurationPage() {
  const q = useAdminGet<SettingsData>('settings', '/settings');
  const can = useCan();
  if (q.isPending) return <CardSkeleton />;
  if (q.isError) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  const readOnly = !can('settings.manage');
  return (
    <>
      <PageHeader eyebrow="App control" title="App configuration" description="Store name, logo, theme, contact details and customer app behaviour. Changes reach the app without a new build." />
      <div className="space-y-6">
        <Branding tenant={q.data.tenant} readOnly={readOnly} />
        <Behaviour settings={q.data.settings} readOnly={readOnly} />
        <Card className="p-6">
          <h2 className="font-display text-xl font-semibold text-ink">Also configured from the console</h2>
          <ul className="mt-3 grid gap-2 text-sm sm:grid-cols-2 lg:grid-cols-3">
            {[
              ['/admin/app-control/features', 'Feature visibility'],
              ['/admin/app-control/navigation', 'Navigation'],
              ['/admin/app-control/homepage', 'Homepage sections'],
              ['/admin/banners', 'Banners'],
              ['/admin/offers', 'Offers'],
              ['/admin/app-control/content', 'Content & policies'],
            ].map(([to, label]) => (
              <li key={to}><Link to={to} className="font-semibold text-brand-ink hover:underline">{label} →</Link></li>
            ))}
          </ul>
        </Card>
      </div>
    </>
  );
}

function Behaviour({ settings, readOnly }: { settings: SettingsData['settings']; readOnly: boolean }) {
  const qc = useQueryClient();
  const { branches } = useBranding();
  const get = <T,>(key: string, fallback: T): T => (settings.find((s) => s.key === key)?.value as T) ?? fallback;
  const initial = () => ({
    shopLabel: get('shop_label', 'Shop'),
    currency: get('currency', 'INR'),
    defaultBranchId: get<string>('default_branch_id', ''),
    idle: String(get('admin_idle_timeout_minutes', 30)),
    methods: get<string[]>('payment_methods', ['UPI', 'CARD', 'NET_BANKING']),
  });
  const [v, setV] = useState(initial);
  // Re-sync when the saved settings reload.
  useEffect(() => setV(initial()), [settings]);
  const [saving, setSaving] = useState(false);
  const idle = Number(v.idle);
  const valid = Number.isInteger(idle) && idle >= 5 && idle <= 720 && v.methods.length > 0;

  const save = async () => {
    setSaving(true);
    try {
      const put = (key: string, value: unknown) => request(staffApi, { method: 'PUT', url: '/settings/app', data: { key, value } });
      await put('shop_label', v.shopLabel);
      await put('currency', v.currency);
      if (v.defaultBranchId) await put('default_branch_id', v.defaultBranchId);
      await put('admin_idle_timeout_minutes', idle);
      await put('payment_methods', v.methods);
      await qc.invalidateQueries({ queryKey: ['admin', 'settings'] });
      await qc.invalidateQueries({ queryKey: ['public-config'] });
      toast.success('App settings saved');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card className="p-6">
      <h2 className="font-display text-xl font-semibold text-ink">Customer app behaviour</h2>
      <fieldset disabled={readOnly} className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <FormField label="Shop menu name" hint="Shown in the customer app menu">
          <SimpleSelect label="Shop menu name" value={v.shopLabel} onChange={(x) => setV({ ...v, shopLabel: x })} options={[['Shop', 'Shop'], ['Shopping', 'Shopping']]} className="w-full" />
        </FormField>
        <FormField label="Currency"><SimpleSelect label="Currency" value={v.currency} onChange={(x) => setV({ ...v, currency: x })} options={[['INR', 'Indian Rupee (₹)']]} className="w-full" /></FormField>
        <FormField label="Default branch" hint="Used for pickup and the home screen branch card">
          <SimpleSelect label="Default branch" value={v.defaultBranchId || 'NONE'} onChange={(x) => setV({ ...v, defaultBranchId: x === 'NONE' ? '' : x })} options={[['NONE', 'First branch'], ...branches.map((b) => [b.id, b.name] as [string, string])]} className="w-full" />
        </FormField>
        <FormField label="Console auto sign-out" hint="Minutes of inactivity (5–720)" error={Number.isInteger(idle) && idle >= 5 && idle <= 720 ? undefined : 'Enter 5 to 720'}>
          <Input inputMode="numeric" value={v.idle} onChange={(e) => setV({ ...v, idle: e.target.value.replace(/\D/g, '') })} />
        </FormField>
        <fieldset className="sm:col-span-2">
          <legend className="text-sm font-semibold text-ink">Online payment methods for installments</legend>
          <div className="mt-2 flex flex-wrap gap-4">
            {ONLINE_METHODS.map((m) => (
              <label key={m} className="flex items-center gap-2 text-sm text-ink-2">
                <Checkbox checked={v.methods.includes(m)} onCheckedChange={(on) => setV({ ...v, methods: on ? [...v.methods, m] : v.methods.filter((x) => x !== m) })} />
                {PAYMENT_METHOD_LABEL[m]}
              </label>
            ))}
          </div>
        </fieldset>
      </fieldset>
      {!readOnly && <Button className="mt-6" disabled={!valid} loading={saving} onClick={() => void save()}>Save app settings</Button>}
    </Card>
  );
}
