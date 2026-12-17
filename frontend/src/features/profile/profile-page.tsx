import { useRef } from 'react';
import { Bell, BookOpenText, Camera, ChevronRight, FileText, Gem, Headset, Heart, HelpCircle, Info, LogOut, Package, ReceiptText, RotateCcw, ScrollText, ShieldCheck, Trash2, UserPen, XOctagon } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { logout } from '@/api/client';
import { errorMessage } from '@/api/errors';
import { CardSkeleton, ErrorState } from '@/components/common/states';
import { Avatar } from '@/components/ui/controls';
import { useQueryClient } from '@tanstack/react-query';
import { DOCUMENT_ROUTES } from '@/constants/status';
import { useAppConfig } from '@/features/app-config/api';
import { useBranding } from '@/hooks/use-branding';
import type { FeatureKey } from '@/types/api';
import { maskMobile } from '@/utils/format';
import { useMe, useUploadPhoto } from './api';

type Item = { to: string; label: string; icon: typeof Bell; show?: boolean };

const POLICY_ICON: Record<string, typeof Bell> = { TERMS: ScrollText, PRIVACY: ShieldCheck, REFUND: RotateCcw, CANCELLATION: XOctagon, SCHEME_TERMS: FileText, SHIPPING: Package, FAQ: HelpCircle };

/** Menu built from what the store has enabled and published, so nothing here leads to a switched-off page. */
function useGroups(): { title: string; items: Item[] }[] {
  const { data: config } = useAppConfig();
  const { documents } = useBranding();
  const on = (k: FeatureKey) => (config ? config.features[k] !== false : true);
  const published = new Set(documents.map((d) => d.kind));
  const policy = (kind: string): Item => ({ to: `/profile/policies/${DOCUMENT_ROUTES[kind].slug}`, label: documents.find((d) => d.kind === kind)?.title ?? DOCUMENT_ROUTES[kind].label, icon: POLICY_ICON[kind] ?? FileText, show: published.has(kind as never) });
  return [
    {
      title: 'Account',
      items: [
        { to: '/profile/edit', label: 'Edit Profile', icon: UserPen },
        { to: '/savings', label: 'My Schemes', icon: Gem, show: on('savings') },
        { to: '/orders', label: 'My Orders', icon: Package, show: on('orders') },
        { to: '/wishlist', label: 'Wishlist', icon: Heart, show: on('shop') },
        { to: '/transactions', label: 'Transactions', icon: ReceiptText, show: on('transactions') },
        { to: '/ledger', label: 'Ledger & statements', icon: BookOpenText, show: on('savings') },
        { to: '/profile/notifications', label: 'Notification preferences', icon: Bell, show: on('notifications') },
      ],
    },
    { title: 'Policies', items: ['TERMS', 'PRIVACY', 'REFUND', 'CANCELLATION', 'SCHEME_TERMS', 'SHIPPING', 'FAQ'].map(policy) },
    {
      title: 'Support',
      items: [
        { to: '/profile/contact', label: 'Contact Us', icon: Headset, show: on('contactUs') },
        { ...policy('ABOUT'), icon: Info },
      ],
    },
  ].map((g) => ({ ...g, items: g.items.filter((i) => i.show !== false) })).filter((g) => g.items.length);
}

export default function ProfilePage() {
  const me = useMe();
  const upload = useUploadPhoto();
  const fileRef = useRef<HTMLInputElement>(null);
  const navigate = useNavigate();
  const qc = useQueryClient();
  const groups = useGroups();

  const onFile = async (file?: File) => {
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) return toast.error('Please choose an image under 2 MB.');
    try {
      await upload.mutateAsync(file);
      toast.success('Profile photo updated');
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };

  const signOut = async () => {
    await logout('customer');
    qc.clear();
    navigate('/login', { replace: true });
  };

  return (
    <div className="mx-auto max-w-2xl">
      {me.isPending ? (
        <CardSkeleton />
      ) : me.isError ? (
        <ErrorState error={me.error} onRetry={() => me.refetch()} />
      ) : (
        <section className="flex flex-col items-center text-center">
          <div className="relative">
            <Avatar src={me.data.photoUrl} name={me.data.fullName} className="size-28 border-2 border-brand/40 text-3xl" />
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="absolute bottom-0 right-0 flex size-9 items-center justify-center rounded-full border-2 border-bg bg-night text-on-night shadow-soft transition-transform hover:scale-105"
              aria-label="Change profile photo"
              disabled={upload.isPending}
            >
              <Camera className="size-4" />
            </button>
            <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" onChange={(e) => void onFile(e.target.files?.[0])} tabIndex={-1} />
          </div>
          <h1 className="mt-5 font-display text-[34px] font-semibold text-ink">{me.data.fullName}</h1>
          <p className="mt-1 text-sm text-muted tabular">{maskMobile(me.data.mobile)}</p>
          <div className="mt-3 flex flex-wrap justify-center gap-2 text-xs">
            {me.data.email && <span className="rounded-full bg-surface-2 px-3 py-1 text-ink-2">{me.data.email}</span>}
            {me.data.pincode && <span className="rounded-full bg-surface-2 px-3 py-1 text-ink-2">PIN {me.data.pincode}</span>}
            <span className="rounded-full bg-brand-soft px-3 py-1 font-mono font-semibold text-brand-ink">{me.data.customerCode}</span>
          </div>
          {me.data.status === 'DELETION_REQUESTED' && <p className="mt-4 rounded-lg bg-warning-soft px-4 py-2 text-sm text-warning">Account deletion requested — our team will contact you.</p>}
        </section>
      )}

      <div className="mt-10 space-y-8">
        {groups.map((g) => (
          <nav key={g.title} aria-label={g.title}>
            <h2 className="eyebrow mb-3 px-1">{g.title}</h2>
            <ul className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-surface">
              {g.items.map((it) => (
                <li key={it.to}>
                  <Link to={it.to} className="flex items-center gap-4 px-5 py-4 transition-colors hover:bg-surface-2/60">
                    <it.icon className="size-5 text-brand-ink" strokeWidth={1.6} />
                    <span className="flex-1 text-[15px] font-medium text-ink">{it.label}</span>
                    <ChevronRight className="size-4 text-muted" />
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        ))}
        <div className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-surface">
          <button type="button" onClick={() => void signOut()} className="flex w-full items-center gap-4 px-5 py-4 text-left transition-colors hover:bg-surface-2/60">
            <LogOut className="size-5 text-ink-2" strokeWidth={1.6} />
            <span className="flex-1 text-[15px] font-medium text-ink">Logout</span>
          </button>
          <Link to="/profile/delete" className="flex items-center gap-4 px-5 py-4 transition-colors hover:bg-danger-soft/50">
            <Trash2 className="size-5 text-danger" strokeWidth={1.6} />
            <span className="flex-1 text-[15px] font-medium text-danger">Delete Account</span>
            <ChevronRight className="size-4 text-muted" />
          </Link>
        </div>
        <p className="flex items-center justify-center gap-1.5 pb-4 text-xs text-muted">
          <FileText className="size-3.5" /> Member since {me.data ? new Date(me.data.createdAt).getFullYear() : '—'}
        </p>
      </div>
    </div>
  );
}
