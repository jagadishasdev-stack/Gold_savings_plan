import { FamilySummary } from '@/features/family/family-pages';
import { motion } from 'framer-motion';
import { AlertTriangle, ArrowRight, BookOpenText, CalendarClock, Gem, IndianRupee, ReceiptText, ShoppingBag, Sparkles } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Amount, AmountDisplay } from '@/components/common/amount';
import { GoldCard, QuickAction } from '@/components/common/cards';
import { SectionHeading } from '@/components/common/page';
import { ProgressBar, SegmentedProgress } from '@/components/common/progress';
import { CardSkeleton, ErrorState } from '@/components/common/states';
import { StatusBadge } from '@/components/common/status-badge';
import { GoldRateCard } from '@/components/domain/gold-rate-card';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { ENROLLMENT_STATUS } from '@/constants/status';
import { useBranding } from '@/hooks/use-branding';
import { useAppConfig } from '@/features/app-config/api';
import type { CustomerDashboard, DashboardEnrollment, FeatureKey, Offer } from '@/types/api';
import { BannerCarousel, BranchInfo, LatestNotifications, ProductRail, RewardsHighlight, ShopCategories, Testimonials } from './home-sections';
import { formatDate, greeting } from '@/utils/format';
import { useDashboard } from './api';

const rise = { initial: { opacity: 0, y: 14 }, animate: { opacity: 1, y: 0 } };

export default function HomePage() {
  const q = useDashboard();
  const { storeName } = useBranding();
  const firstName = q.data?.customer.fullName.split(' ')[0];

  return (
    <div className="space-y-10">
      <motion.header {...rise} transition={{ duration: 0.5 }} className="flex items-end justify-between gap-4">
        <div>
          <p className="eyebrow">{new Intl.DateTimeFormat('en-IN', { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date())}</p>
          <h1 className="mt-2 font-display text-[34px] font-semibold leading-[1.05] text-ink sm:text-[44px]">
            {greeting()},{' '}
            {firstName ? <span className="italic text-brand-ink">{firstName}</span> : <Skeleton className="inline-block h-9 w-32 align-middle" />}
          </h1>
        </div>
        <p className="hidden max-w-[220px] text-right text-sm text-muted md:block">Your savings with {storeName}, all in one place.</p>
      </motion.header>

      {q.isPending ? (
        <>
          <CardSkeleton className="h-[300px]" />
          <div className="grid grid-cols-4 gap-4">
            {[0, 1, 2, 3].map((i) => (
              <Skeleton key={i} className="h-24 rounded-xl" />
            ))}
          </div>
        </>
      ) : q.isError ? (
        <ErrorState error={q.error} onRetry={() => q.refetch()} />
      ) : (
        <Dashboard data={q.data} />
      )}
    </div>
  );
}

function Dashboard({ data }: { data: CustomerDashboard }) {
  const { data: config } = useAppConfig();
  const primary = data.primary;
  const next = data.nextPayment;
  const payTo = next ? `/checkout/${next.id}` : '/schemes';
  const on = (k: FeatureKey) => (config ? config.features[k] !== false : true);
  // Sections, their order and visibility come from the admin (Homepage control). Before the config
  // loads we show the classic savings layout.
  const sections = config?.homepage.map((s) => s.key) ?? ['SAVINGS_SUMMARY', 'QUICK_ACTIONS', 'ACTIVE_SCHEME', 'GOLD_RATE', 'OFFERS'];

  const render = (key: string, i: number): React.ReactNode => {
    switch (key) {
      case 'FAMILY_SAVINGS': return on('familySavings') ? <FamilySummary key={key} /> : null;
      case 'HERO_BANNER':
        return config?.banners.length ? <BannerCarousel key={key} banners={config.banners} /> : null;
      case 'SAVINGS_SUMMARY':
        return (
          <div key={key} className="space-y-6">
            {data.totals.overdueCount > 0 && next && (
              <motion.div {...rise} role="alert" className="flex flex-col gap-3 rounded-xl border border-danger/25 bg-danger-soft px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
                <p className="flex items-start gap-3 text-sm text-danger">
                  <AlertTriangle className="mt-0.5 size-4 shrink-0" />
                  <span>
                    You have {data.totals.overdueCount} overdue installment{data.totals.overdueCount > 1 ? 's' : ''}. Pay now to keep your scheme benefits.
                  </span>
                </p>
                <Button asChild size="sm" variant="danger">
                  <Link to={payTo}>Pay now</Link>
                </Button>
              </motion.div>
            )}
            {primary ? <SavingsHero data={data} primary={primary} /> : <StartSavingHero />}
            {data.savings.familyGroups.length > 0 && <SavingsSplit savings={data.savings} />}
            {data.enrollments.length > 1 && (
              <section>
                <SectionHeading eyebrow="Portfolio" title="All your plans" action={<Link to="/savings" className="text-sm font-semibold text-brand-ink hover:underline">View all</Link>} />
                <div className="scrollbar-none -mx-4 flex snap-x gap-4 overflow-x-auto px-4 pb-2 sm:mx-0 sm:grid sm:grid-cols-2 sm:px-0 lg:grid-cols-3">
                  {data.enrollments.map((e) => (
                    <PlanMini key={e.id} e={e} />
                  ))}
                </div>
              </section>
            )}
          </div>
        );
      case 'QUICK_ACTIONS': {
        const actions = [
          { icon: IndianRupee, label: 'Pay Installment', to: payTo, show: true },
          { icon: BookOpenText, label: 'View Ledger', to: '/ledger', show: on('savings') },
          { icon: Gem, label: 'My Schemes', to: '/savings', show: on('savings') },
          { icon: ShoppingBag, label: config?.shopLabel ?? 'Shop', to: '/shop', show: on('shop') },
          { icon: ReceiptText, label: 'Transactions', to: '/transactions', show: on('transactions') },
        ].filter((a) => a.show).slice(0, 4);
        return (
          <motion.nav key={key} {...rise} transition={{ delay: 0.1, duration: 0.5 }} aria-label="Quick actions" className="grid grid-cols-4 gap-2 sm:gap-6 lg:mx-auto lg:max-w-2xl">
            {actions.map((a) => (
              <QuickAction key={a.label} icon={a.icon} label={a.label} to={a.to} />
            ))}
          </motion.nav>
        );
      }
      case 'ACTIVE_SCHEME': {
        const pairWithRate = sections[i + 1] === 'GOLD_RATE';
        const card = primary ? <ActiveScheme e={primary} /> : <ExploreCard />;
        return pairWithRate ? (
          <div key={key} className="grid gap-6 lg:grid-cols-[1.25fr_1fr]">
            {card}
            <GoldRateCard data={data.goldRates} compact />
          </div>
        ) : (
          <div key={key}>{card}</div>
        );
      }
      case 'GOLD_RATE':
        return sections[i - 1] === 'ACTIVE_SCHEME' ? null : <GoldRateCard key={key} data={data.goldRates} compact />;
      case 'SHOP':
        return <ShopCategories key={key} />;
      case 'FEATURED_PRODUCTS':
        return <ProductRail key={key} title="Featured jewellery" eyebrow="Handpicked" filters={{ featured: true, sort: 'featured' }} />;
      case 'LATEST_PRODUCTS':
        return <ProductRail key={key} title="New arrivals" eyebrow="Just in" filters={{ sort: 'newest' }} />;
      case 'OFFERS':
        return data.offers.length > 0 ? <Offers key={key} offers={data.offers} /> : null;
      case 'NOTIFICATIONS':
        return <LatestNotifications key={key} />;
      case 'TESTIMONIALS':
        return <Testimonials key={key} />;
      case 'REWARDS':
        return on('familySavings') && on('rewards') ? <RewardsHighlight key={key} /> : null;
      case 'BRANCH_INFO':
        return <BranchInfo key={key} />;
      default:
        return null;
    }
  };

  return <>{sections.map(render)}</>;
}

function SavingsHero({ data, primary }: { data: CustomerDashboard; primary: DashboardEnrollment }) {
  const next = primary.summary.nextInstallment;
  return (
    <GoldCard image={primary.scheme.imageUrl ?? '/images/hero-temple-necklace.webp'}>
      <div className="relative p-6 sm:p-9">
        <div className="flex items-start justify-between gap-4">
          <p className="text-[11px] font-semibold uppercase tracking-[0.28em] text-brand-on-night">My Gold Savings</p>
          <StatusBadge status={primary.status} map={ENROLLMENT_STATUS} className="bg-white/10 text-on-night" />
        </div>

        <div className="mt-6">
          <p className="text-sm text-on-night/60">Total saved</p>
          <AmountDisplay value={data.totals.totalSaved} size="xl" className="mt-1 text-on-night" />
          {data.totals.activePlans > 1 && <p className="mt-2 text-xs text-on-night/60">Across {data.totals.activePlans} active plans</p>}
        </div>

        <div className="mt-8 max-w-md">
          <div className="flex items-baseline justify-between text-sm">
            <span className="font-semibold text-on-night">{primary.scheme.name}</span>
            <span className="text-on-night/70 tabular">
              {primary.paidInstallments} of {primary.installmentCount} installments completed
            </span>
          </div>
          <SegmentedProgress total={primary.installmentCount} done={primary.paidInstallments} className="mt-3 text-on-night" barClassName="bg-brand-on-night" />
        </div>

        <div className="mt-8 flex flex-col gap-5 border-t border-white/10 pt-6 sm:flex-row sm:items-end sm:justify-between">
          {next ? (
            <div className="flex gap-8">
              <div>
                <p className="text-xs text-on-night/60">Next installment</p>
                <Amount value={next.amount} className="mt-1 block font-display text-2xl text-on-night" />
              </div>
              <div>
                <p className="text-xs text-on-night/60">{next.isOverdue ? 'Was due' : 'Due on'}</p>
                <p className={next.isOverdue ? 'mt-1.5 font-semibold text-danger' : 'mt-1.5 font-semibold text-on-night'}>{formatDate(next.dueDate)}</p>
              </div>
            </div>
          ) : (
            <p className="text-sm text-on-night/70">All installments paid. Matures on {formatDate(primary.maturityDate)}.</p>
          )}
          {next ? (
            <Button asChild variant="gold" size="lg" className="sm:w-auto">
              <Link to={`/checkout/${next.id}`}>
                Pay installment <ArrowRight />
              </Link>
            </Button>
          ) : (
            <Button asChild variant="gold" size="lg">
              <Link to={`/savings/${primary.id}`}>View plan</Link>
            </Button>
          )}
        </div>
      </div>
    </GoldCard>
  );
}

/** Individual and family savings side by side; the ledgers stay separate, only the display total combines them. */
function SavingsSplit({ savings }: { savings: CustomerDashboard['savings'] }) {
  const cells = [
    { label: 'Individual', value: savings.individual, to: '/savings' },
    { label: 'Family', value: savings.family ?? '0', to: savings.familyGroups.length === 1 ? `/family/${savings.familyGroups[0].id}` : '/family' },
    { label: 'Combined', value: savings.combined },
  ];
  return (
    <motion.section {...rise} aria-label="My savings" className="grid grid-cols-3 divide-x divide-line rounded-xl border border-line bg-surface">
      {cells.map((c) => {
        const body = (
          <>
            <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-muted">{c.label}</p>
            <AmountDisplay value={c.value} size="md" className={c.to ? 'mt-1' : 'mt-1 text-brand-ink'} />
          </>
        );
        return c.to ? (
          <Link key={c.label} to={c.to} className="px-4 py-4 transition-colors hover:bg-surface-2 sm:px-6">{body}</Link>
        ) : (
          <div key={c.label} className="px-4 py-4 sm:px-6">{body}</div>
        );
      })}
    </motion.section>
  );
}

function StartSavingHero() {
  return (
    <GoldCard image="/images/bridal-portrait.webp">
      <div className="max-w-lg p-7 sm:p-10">
        <p className="text-[11px] font-semibold uppercase tracking-[0.28em] text-brand-on-night">Begin your savings</p>
        <h2 className="mt-4 font-display text-[36px] font-medium leading-[1.08] text-on-night sm:text-[44px]">Plan today for the jewellery you will treasure tomorrow.</h2>
        <p className="mt-4 text-[15px] leading-relaxed text-on-night/70">Choose a monthly amount that suits you. Your savings are recorded with every payment and can be redeemed towards jewellery at maturity.</p>
        <Button asChild variant="gold" size="lg" className="mt-8">
          <Link to="/schemes">
            Explore schemes <ArrowRight />
          </Link>
        </Button>
      </div>
    </GoldCard>
  );
}

function ActiveScheme({ e }: { e: DashboardEnrollment }) {
  const next = e.summary.nextInstallment;
  return (
    <section className="rounded-xl border border-line bg-surface p-5 shadow-soft sm:p-6" aria-labelledby="active-scheme">
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="eyebrow">Active scheme</p>
          <h2 id="active-scheme" className="mt-1 font-display text-2xl font-semibold text-ink">
            {e.scheme.name}
          </h2>
          <p className="mt-0.5 font-mono text-xs text-muted">{e.enrollmentNumber}</p>
        </div>
        <Link to={`/savings/${e.id}`} className="text-[13px] font-semibold text-brand-ink hover:underline">
          Details
        </Link>
      </div>
      <dl className="mt-5 grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-3">
        <Fact label="Installment" value={<Amount value={e.installmentAmount} />} />
        <Fact label="Frequency" value={e.frequency === 'WEEKLY' ? 'Weekly' : 'Monthly'} />
        <Fact label="Start date" value={formatDate(e.startDate)} />
        <Fact label="Maturity date" value={formatDate(e.maturityDate)} />
        <Fact label="Next payment" value={next ? formatDate(next.dueDate) : '—'} />
        <Fact label="Saved so far" value={<Amount value={e.ledgerBalance} />} />
      </dl>
      <div className="mt-6">
        <div className="mb-2 flex justify-between text-[13px]">
          <span className="text-muted">Progress</span>
          <span className="font-semibold text-ink tabular">{e.summary.progressPercent}%</span>
        </div>
        <ProgressBar value={e.summary.progressPercent} label={`${e.scheme.name} progress`} />
      </div>
    </section>
  );
}

function Fact({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div>
      <dt className="text-xs text-muted">{label}</dt>
      <dd className="mt-1 text-[15px] font-semibold text-ink">{value}</dd>
    </div>
  );
}

function ExploreCard() {
  return (
    <section className="flex flex-col justify-between rounded-xl border border-line bg-surface p-6 shadow-soft">
      <div>
        <Sparkles className="size-6 text-brand-ink" strokeWidth={1.5} />
        <h2 className="mt-4 font-display text-2xl font-semibold text-ink">Find the right plan</h2>
        <p className="mt-2 text-sm leading-relaxed text-muted">Compare durations, monthly amounts and benefits before you join.</p>
      </div>
      <Button asChild variant="outline" className="mt-6 self-start">
        <Link to="/schemes">View schemes</Link>
      </Button>
    </section>
  );
}

function PlanMini({ e }: { e: DashboardEnrollment }) {
  return (
    <Link to={`/savings/${e.id}`} className="block w-[78%] shrink-0 snap-start rounded-xl border border-line bg-surface p-5 shadow-soft transition-shadow hover:shadow-lift sm:w-auto">
      <div className="flex items-start justify-between gap-2">
        <p className="font-display text-xl font-semibold text-ink">{e.scheme.name}</p>
        <StatusBadge status={e.status} map={ENROLLMENT_STATUS} />
      </div>
      <Amount value={e.ledgerBalance} className="mt-3 block font-display text-[28px] text-ink" />
      <p className="mt-1 text-xs text-muted">
        {e.paidInstallments}/{e.installmentCount} paid · matures {formatDate(e.maturityDate)}
      </p>
      <ProgressBar value={e.summary.progressPercent} className="mt-4" label={`${e.scheme.name} progress`} />
    </Link>
  );
}

function Offers({ offers }: { offers: Offer[] }) {
  return (
    <section>
      <SectionHeading eyebrow="For our members" title="From the showroom" />
      <div className="scrollbar-none -mx-4 flex snap-x gap-4 overflow-x-auto px-4 pb-2 sm:mx-0 sm:grid sm:grid-cols-3 sm:px-0">
        {offers.map((o) => (
          <Link key={o.id} to={`/offers/${o.id}`} className="group relative block aspect-[4/5] w-[72%] shrink-0 snap-start overflow-hidden rounded-xl bg-night sm:w-auto">
            {o.imageUrl && <img src={o.imageUrl} alt="" loading="lazy" className="absolute inset-0 size-full object-cover opacity-85 transition-transform duration-[1.2s] ease-luxe group-hover:scale-105" />}
            <div className="absolute inset-0 bg-gradient-to-t from-night via-night/30 to-transparent" />
            <div className="absolute inset-x-5 bottom-5 text-on-night">
              {o.subtitle && <p className="text-[10.5px] font-semibold uppercase tracking-[0.22em] text-brand-on-night">{o.subtitle}</p>}
              <p className="mt-1.5 font-display text-2xl font-semibold leading-tight">{o.title}</p>
              {o.validTo && (
                <p className="mt-2 inline-flex items-center gap-1 text-xs text-on-night/70">
                  <CalendarClock className="size-3.5" /> Until {formatDate(o.validTo)}
                </p>
              )}
            </div>
          </Link>
        ))}
      </div>
    </section>
  );
}
