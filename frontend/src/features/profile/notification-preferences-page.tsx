import { PageHeader } from '@/components/common/page';
import { CardSkeleton, ErrorState } from '@/components/common/states';
import { Card } from '@/components/ui/card';
import { Switch } from '@/components/ui/controls';
import type { NotificationPreferences } from '@/types/api';
import { usePreferences, useUpdatePreferences } from './api';

const TOPICS: { key: keyof NotificationPreferences; label: string; hint: string; locked?: boolean }[] = [
  { key: 'paymentReminders', label: 'Payment reminders', hint: 'Before and on the due date of each installment' },
  { key: 'paymentUpdates', label: 'Payment receipts', hint: 'Confirmation of successful and failed payments', locked: true },
  { key: 'maturityReminders', label: 'Maturity reminders', hint: 'When your plan matures and before the redemption window closes' },
  { key: 'schemeUpdates', label: 'Scheme updates', hint: 'Changes and redemption updates on your plans' },
  { key: 'offers', label: 'Jewellery offers', hint: 'Collections and events for scheme members' },
  { key: 'announcements', label: 'Announcements', hint: 'Store timings and general news' },
  { key: 'goldRateUpdates', label: 'Daily gold rate', hint: 'One message a day when the showroom publishes rates' },
];

const CHANNELS: { key: keyof NotificationPreferences; label: string }[] = [
  { key: 'pushEnabled', label: 'Mobile app push notifications' },
  { key: 'whatsappEnabled', label: 'WhatsApp' },
];

export default function NotificationPreferencesPage() {
  const q = usePreferences();
  const update = useUpdatePreferences();
  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader back="/profile" title="Notification preferences" description="Payment receipts are always sent so you have a record of every payment." />
      {q.isPending ? (
        <CardSkeleton />
      ) : q.isError ? (
        <ErrorState error={q.error} onRetry={() => q.refetch()} />
      ) : (
        <>
          <Card className="divide-y divide-line">
            {TOPICS.map((t) => (
              <label key={t.key} className="flex cursor-pointer items-center justify-between gap-6 px-5 py-4">
                <span>
                  <span className="block text-[15px] font-semibold text-ink">{t.label}</span>
                  <span className="block text-[13px] text-muted">{t.hint}</span>
                </span>
                <Switch checked={t.locked ? true : q.data[t.key]} disabled={t.locked} onCheckedChange={(v) => update.mutate({ [t.key]: v })} aria-label={t.label} />
              </label>
            ))}
          </Card>
          <h2 className="eyebrow mb-3 mt-8 px-1">Channels</h2>
          <Card className="divide-y divide-line">
            {CHANNELS.map((c) => (
              <label key={c.key} className="flex cursor-pointer items-center justify-between px-5 py-4">
                <span className="text-[15px] font-semibold text-ink">{c.label}</span>
                <Switch checked={q.data[c.key]} onCheckedChange={(v) => update.mutate({ [c.key]: v })} aria-label={c.label} />
              </label>
            ))}
          </Card>
        </>
      )}
    </div>
  );
}
