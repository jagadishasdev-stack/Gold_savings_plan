import { useState } from 'react';
import { Building2, Lock } from 'lucide-react';
import { PageHeader } from '@/components/common/page';
import { ErrorState, ListSkeleton } from '@/components/common/states';
import { StatusBadge } from '@/components/common/status-badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Switch } from '@/components/ui/controls';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { FEATURE_VISIBILITY } from '@/constants/status';
import { navIcon } from '@/features/app-config/icons';
import { useBranding } from '@/hooks/use-branding';
import { useCan } from '@/routes/guards';
import type { FeatureVisibility } from '@/types/api';
import { cn } from '@/utils/cn';
import { useAdminGet, useAdminMutation } from '../api';

export interface AdminFeature {
  id: string;
  featureKey: string;
  clientKey?: string;
  featureName: string;
  description: string | null;
  visibility: FeatureVisibility;
  enabled: boolean;
  isCore: boolean;
  displayOrder: number;
  icon: string | null;
  route: string | null;
  navPlacement: 'BOTTOM' | 'MENU' | 'NONE';
  navLabel: string | null;
  overrides: { branchId: string; visibility: FeatureVisibility }[];
}

export const useAdminFeatures = () => useAdminGet<AdminFeature[]>('app-features', '/admin/app-config/features');

const LEVELS: { value: FeatureVisibility; label: string; hint: string }[] = [
  { value: 'VISIBLE', label: 'Visible', hint: 'In the menu and usable' },
  { value: 'HIDDEN', label: 'Hidden', hint: 'Not in the menu, still reachable by link' },
  { value: 'DISABLED', label: 'Disabled', hint: 'Removed; the API refuses it' },
];

/**
 * Customer App Control → Feature Management. Turning a feature off removes its
 * menu entry, its routes AND its API (customers get FEATURE_DISABLED), for every
 * customer or just one branch.
 */
export default function AppFeaturesPage() {
  const q = useAdminFeatures();
  const can = useCan();
  const editable = can('app_features.update');
  const [branchFor, setBranchFor] = useState<AdminFeature | null>(null);
  const set = useAdminMutation<{ key: string; visibility: FeatureVisibility }>((v) => ({ method: 'PATCH', url: `/admin/app-config/features/${v.key}`, data: { visibility: v.visibility } }), {
    invalidate: ['app-features', 'dashboard'],
    success: 'Customer app updated',
  });

  return (
    <>
      <PageHeader
        eyebrow="App control"
        title="Customer app features"
        description="Switch features of the customer app on or off. Changes apply within a minute, without an app update, and every change is recorded in the audit log."
      />
      {q.isPending ? (
        <ListSkeleton rows={8} />
      ) : q.isError ? (
        <ErrorState error={q.error} onRetry={() => q.refetch()} />
      ) : (
        <Card className="divide-y divide-line">
          {q.data.map((f) => {
            const Icon = navIcon(f.icon);
            const pending = set.isPending && set.variables?.key === f.featureKey;
            return (
              <div key={f.id} className="flex flex-col gap-3 px-5 py-4 lg:flex-row lg:items-center">
                <div className="flex min-w-0 flex-1 items-center gap-4">
                  <span className={cn('flex size-10 shrink-0 items-center justify-center rounded-full', f.enabled ? 'bg-brand-soft text-brand-ink' : 'bg-surface-2 text-muted')}>
                    <Icon className="size-5" strokeWidth={1.6} />
                  </span>
                  <div className="min-w-0">
                    <p className="flex items-center gap-2 font-semibold text-ink">
                      {f.featureName}
                      {f.isCore && <span className="inline-flex items-center gap-1 text-[11px] font-medium text-muted"><Lock className="size-3" /> Core</span>}
                    </p>
                    <p className="text-xs text-muted">{f.description}</p>
                    {f.overrides.length > 0 && (
                      <p className="mt-0.5 text-[11px] font-semibold text-info">{f.overrides.length} branch rule{f.overrides.length > 1 ? 's' : ''}</p>
                    )}
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-3">
                  <label className="flex items-center gap-2 text-sm">
                    <Switch
                      checked={f.enabled}
                      disabled={!editable || f.isCore || pending}
                      onCheckedChange={(on) => set.mutate({ key: f.featureKey, visibility: on ? 'VISIBLE' : 'DISABLED' })}
                      aria-label={`${f.featureName} ${f.enabled ? 'on' : 'off'}`}
                    />
                    <span className={cn('w-8 font-semibold', f.enabled ? 'text-success' : 'text-muted')}>{f.enabled ? 'ON' : 'OFF'}</span>
                  </label>
                  <div role="radiogroup" aria-label={`${f.featureName} visibility`} className="flex rounded-full border border-line p-0.5">
                    {LEVELS.map((l) => (
                      <button
                        key={l.value}
                        type="button"
                        role="radio"
                        aria-checked={f.visibility === l.value}
                        title={l.hint}
                        disabled={!editable || f.isCore || pending}
                        onClick={() => f.visibility !== l.value && set.mutate({ key: f.featureKey, visibility: l.value })}
                        className={cn(
                          'rounded-full px-3 py-1 text-xs font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-60',
                          f.visibility === l.value ? (l.value === 'DISABLED' ? 'bg-danger text-white' : l.value === 'HIDDEN' ? 'bg-info text-white' : 'bg-night text-on-night') : 'text-muted hover:text-ink',
                        )}
                      >
                        {l.label}
                      </button>
                    ))}
                  </div>
                  {!f.isCore && (
                    <Button variant="ghost" size="sm" onClick={() => setBranchFor(f)}>
                      <Building2 /> By branch
                    </Button>
                  )}
                </div>
              </div>
            );
          })}
        </Card>
      )}
      <p className="mt-4 text-xs text-muted">Visible = shown in the menu · Hidden = not in the menu but reachable by link or banner · Disabled = removed and blocked by the server.</p>
      {branchFor && <BranchDialog feature={q.data?.find((f) => f.id === branchFor.id) ?? branchFor} editable={editable} onClose={() => setBranchFor(null)} />}
    </>
  );
}

function BranchDialog({ feature, editable, onClose }: { feature: AdminFeature; editable: boolean; onClose: () => void }) {
  const { branches } = useBranding();
  const save = useAdminMutation<{ branchId: string; visibility: FeatureVisibility | null }>(
    (v) => ({ method: 'PUT', url: `/admin/app-config/features/${feature.featureKey}/branches/${v.branchId}`, data: { visibility: v.visibility } }),
    { invalidate: ['app-features'], success: 'Branch setting saved' },
  );
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{feature.featureName} by branch</DialogTitle>
          <DialogDescription>
            By default every branch follows the store-wide setting (<StatusBadge status={feature.visibility} map={FEATURE_VISIBILITY} />). Override it for customers registered at a particular branch.
          </DialogDescription>
        </DialogHeader>
        <ul className="divide-y divide-line rounded-lg border border-line">
          {branches.map((b) => {
            const o = feature.overrides.find((x) => x.branchId === b.id);
            const value = o?.visibility ?? 'INHERIT';
            return (
              <li key={b.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
                <span className="text-sm font-semibold text-ink">{b.name}</span>
                <div role="radiogroup" aria-label={`${b.name} setting`} className="flex rounded-full border border-line p-0.5">
                  {(['INHERIT', 'VISIBLE', 'HIDDEN', 'DISABLED'] as const).map((l) => (
                    <button
                      key={l}
                      type="button"
                      role="radio"
                      aria-checked={value === l}
                      disabled={!editable || save.isPending}
                      onClick={() => value !== l && save.mutate({ branchId: b.id, visibility: l === 'INHERIT' ? null : l })}
                      className={cn('rounded-full px-2.5 py-1 text-[11.5px] font-semibold', value === l ? 'bg-night text-on-night' : 'text-muted hover:text-ink')}
                    >
                      {l === 'INHERIT' ? 'Default' : FEATURE_VISIBILITY[l].label.split(' ')[0]}
                    </button>
                  ))}
                </div>
              </li>
            );
          })}
        </ul>
        <DialogFooter>
          <Button onClick={onClose}>Done</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
