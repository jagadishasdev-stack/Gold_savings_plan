import { Link } from 'react-router-dom';
import { useBranding } from '@/hooks/use-branding';
import { cn } from '@/utils/cn';

/** Store logo + name. Never hard-codes the jeweller's name. */
export function Logo({ to = '/', className, compact, inverted }: { to?: string; className?: string; compact?: boolean; inverted?: boolean }) {
  const branding = useBranding();
  const { storeName } = branding;
  // On dark backgrounds prefer the light version of the logo when the store has one.
  const logoUrl = (inverted && branding.logoLightUrl) || branding.logoUrl;
  return (
    <Link to={to} className={cn('group inline-flex items-center gap-3', className)} aria-label={`${storeName} home`}>
      {logoUrl ? (
        <img src={logoUrl} alt="" className="size-9 shrink-0 transition-transform duration-500 ease-luxe group-hover:rotate-[8deg]" />
      ) : (
        <span className="flex size-9 items-center justify-center rounded-full border border-brand font-display text-lg text-brand">{storeName[0]}</span>
      )}
      {!compact && (
        <span className="flex flex-col leading-none">
          <span className={cn('whitespace-nowrap font-display text-[18px] font-semibold tracking-[0.01em] sm:text-[21px]', inverted ? 'text-on-night' : 'text-ink')}>{storeName}</span>
          <span className={cn('mt-1 text-[9.5px] font-semibold uppercase tracking-[0.32em]', inverted ? 'text-brand-on-night' : 'text-brand-ink')}>Gold Savings</span>
        </span>
      )}
    </Link>
  );
}
