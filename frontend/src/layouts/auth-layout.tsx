import { useEffect, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { BookOpenCheck, LockKeyhole, Phone, ShieldCheck } from 'lucide-react';
import { Outlet } from 'react-router-dom';
import { Logo } from '@/components/common/brand';
import { useBranding } from '@/hooks/use-branding';
import { cn } from '@/utils/cn';

interface Slide {
  image: string;
  eyebrow: string;
  title: string;
}

const CUSTOMER_SLIDES: Slide[] = [
  { image: '/images/hero-temple-necklace.webp', eyebrow: 'Gold savings scheme', title: 'Save with intention. Wear it for generations.' },
  { image: '/images/bangles-stack.webp', eyebrow: 'Monthly savings', title: 'A little every month, a treasure at maturity.' },
  { image: '/images/bridal-portrait.webp', eyebrow: 'For every celebration', title: 'Plan today for the jewellery of tomorrow.' },
];

const ADMIN_SLIDES: Slide[] = [
  { image: '/images/showroom-display.webp', eyebrow: 'Store console', title: 'Every rupee accounted for, every customer cared for.' },
  { image: '/images/bangles-minimal.webp', eyebrow: 'Collections & ledgers', title: 'Verified payments. Immutable records.' },
];

const EASE = [0.22, 1, 0.36, 1] as const;

/** Cross-fading hero with a slow zoom; captions change with each slide. */
function HeroSlideshow({ slides, className, captionClassName, compact }: { slides: Slide[]; className?: string; captionClassName?: string; compact?: boolean }) {
  const reduce = useReducedMotion();
  const [index, setIndex] = useState(0);

  useEffect(() => {
    if (reduce || slides.length < 2) return;
    const t = setInterval(() => setIndex((i) => (i + 1) % slides.length), 5500);
    return () => clearInterval(t);
  }, [reduce, slides.length]);

  // Warm the cache so cross-fades never flash.
  useEffect(() => {
    slides.forEach((s) => {
      const img = new Image();
      img.src = s.image;
    });
  }, [slides]);

  const slide = slides[index];
  return (
    <div className={cn('relative isolate overflow-hidden bg-night', className)}>
      <AnimatePresence initial={false}>
        <motion.img
          key={slide.image}
          src={slide.image}
          alt=""
          className="absolute inset-0 -z-10 size-full object-cover"
          initial={{ opacity: 0, scale: reduce ? 1 : 1.12 }}
          animate={{ opacity: 0.85, scale: 1 }}
          exit={{ opacity: 0 }}
          transition={{ opacity: { duration: 1.4, ease: 'easeInOut' }, scale: { duration: 7, ease: 'linear' } }}
        />
      </AnimatePresence>
      <div className="absolute inset-0 -z-10 bg-gradient-to-b from-night/55 via-night/15 to-night/90" aria-hidden />
      <div className="absolute inset-x-0 bottom-0 -z-10 h-2/3 bg-gradient-to-t from-night via-night/70 to-transparent" aria-hidden />
      <div className="absolute inset-0 -z-10 bg-[radial-gradient(90%_60%_at_20%_100%,color-mix(in_oklab,var(--brand)_28%,transparent),transparent_70%)]" aria-hidden />
      {!reduce && <GoldDust />}

      <div className={cn('absolute inset-x-0 bottom-0 text-on-night', captionClassName)} aria-live="polite">
        <AnimatePresence mode="wait">
          <motion.div key={index} initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.7, ease: EASE }}>
            <p className="flex items-center gap-2 text-[10.5px] font-semibold uppercase tracking-[0.3em] text-brand-on-night [text-shadow:0_1px_8px_rgb(0_0_0/0.6)]">
              <span className="h-px w-5 bg-brand-on-night" aria-hidden />
              {slide.eyebrow}
            </p>
            <p className={cn('mt-3 max-w-md font-display font-medium italic leading-[1.1] [text-shadow:0_2px_18px_rgb(0_0_0/0.55)]', compact ? 'text-[28px]' : 'text-[44px]')}>{slide.title}</p>
          </motion.div>
        </AnimatePresence>
        {slides.length > 1 && (
          <div className="mt-5 flex gap-1.5" role="tablist" aria-label="Slides">
            {slides.map((s, i) => (
              <button
                key={s.image}
                type="button"
                role="tab"
                aria-selected={i === index}
                aria-label={`Slide ${i + 1}`}
                onClick={() => setIndex(i)}
                className="relative h-[3px] w-8 overflow-hidden rounded-full bg-white/25"
              >
                {i === index && (
                  <motion.span
                    key={index}
                    className="absolute inset-y-0 left-0 bg-brand-on-night"
                    initial={{ width: reduce ? '100%' : '0%' }}
                    animate={{ width: '100%' }}
                    transition={{ duration: reduce ? 0 : 5.5, ease: 'linear' }}
                  />
                )}
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

/** Soft, slowly drifting gold motes. Purely decorative. */
function GoldDust() {
  const motes = [
    { left: '12%', size: 3, delay: 0, duration: 9 },
    { left: '28%', size: 2, delay: 2.5, duration: 11 },
    { left: '47%', size: 4, delay: 1.2, duration: 10 },
    { left: '63%', size: 2, delay: 4, duration: 12 },
    { left: '78%', size: 3, delay: 0.8, duration: 9.5 },
    { left: '90%', size: 2, delay: 3.2, duration: 13 },
  ];
  return (
    <div className="pointer-events-none absolute inset-0 -z-10" aria-hidden>
      {motes.map((m, i) => (
        <motion.span
          key={i}
          className="absolute bottom-0 rounded-full bg-brand-on-night shadow-[0_0_10px_2px_color-mix(in_oklab,var(--brand-on-night)_60%,transparent)]"
          style={{ left: m.left, width: m.size, height: m.size }}
          initial={{ y: 0, opacity: 0 }}
          animate={{ y: '-110%', opacity: [0, 0.9, 0] }}
          transition={{ duration: m.duration, delay: m.delay, repeat: Infinity, ease: 'easeOut' }}
        />
      ))}
    </div>
  );
}

function TrustRow() {
  const items = [
    { icon: LockKeyhole, label: 'OTP secured' },
    { icon: ShieldCheck, label: 'Gateway-verified payments' },
    { icon: BookOpenCheck, label: 'Digital ledger' },
  ];
  return (
    <motion.ul
      className="grid grid-cols-3 gap-2"
      initial="hidden"
      animate="show"
      variants={{ hidden: {}, show: { transition: { staggerChildren: 0.08, delayChildren: 0.5 } } }}
    >
      {items.map(({ icon: Icon, label }) => (
        <motion.li
          key={label}
          variants={{ hidden: { opacity: 0, y: 8 }, show: { opacity: 1, y: 0, transition: { duration: 0.5, ease: EASE } } }}
          className="flex flex-col items-center gap-2 rounded-xl border border-line bg-surface-2/50 px-2 py-3 text-center"
        >
          <span className="flex size-8 items-center justify-center rounded-full bg-brand-soft text-brand-ink">
            <Icon className="size-4" strokeWidth={1.7} />
          </span>
          <span className="text-[11px] font-semibold leading-tight text-ink-2">{label}</span>
        </motion.li>
      ))}
    </motion.ul>
  );
}

/**
 * Sign-in layout.
 * Mobile: immersive hero with a live slideshow; the form rises over it as a sheet.
 * Desktop: split screen with the same slideshow on the left.
 */
export function AuthLayout({ variant = 'customer' }: { image?: string; variant?: 'customer' | 'admin' }) {
  const { storeName, tagline, supportPhone } = useBranding();
  const slides = variant === 'admin' ? ADMIN_SLIDES : CUSTOMER_SLIDES;
  const home = variant === 'admin' ? '/admin' : '/';

  return (
    <div className="min-h-dvh bg-bg lg:grid lg:grid-cols-[1.05fr_1fr]">
      {/* Desktop hero */}
      <aside className="relative hidden lg:block">
        <HeroSlideshow slides={slides} className="sticky top-0 h-dvh" captionClassName="p-12 pb-14" />
        <div className="absolute left-12 top-12">
          <Logo inverted to={home} />
        </div>
      </aside>

      <main className="relative flex min-h-dvh flex-col lg:min-h-0">
        {/* Mobile hero */}
        <div className="relative lg:hidden">
          <HeroSlideshow slides={slides} className="h-[max(38dvh,290px)]" captionClassName="px-6 pb-12" compact />
          <motion.div className="absolute left-5 top-[max(20px,env(safe-area-inset-top))]" initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6, ease: EASE }}>
            <Logo inverted to={home} />
          </motion.div>
        </div>

        {/* Form sheet (mobile) / centred panel (desktop) */}
        <motion.section
          initial={{ y: 40, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          transition={{ duration: 0.7, ease: EASE, delay: 0.1 }}
          className="relative -mt-8 flex flex-1 flex-col rounded-t-[28px] bg-surface px-6 pb-[max(24px,env(safe-area-inset-bottom))] pt-3 shadow-[0_-18px_40px_-24px_rgb(0_0_0/0.45)] lg:mt-0 lg:items-center lg:justify-center lg:rounded-none lg:bg-bg lg:px-12 lg:py-16 lg:shadow-none"
        >
          <span className="mx-auto mb-5 h-1 w-10 rounded-full bg-line-strong lg:hidden" aria-hidden />
          <div className="mx-auto flex w-full max-w-[420px] flex-1 flex-col lg:flex-none">
            <Outlet />
            <div className="mt-auto space-y-5 pt-8 lg:mt-12">
              {variant === 'customer' && <TrustRow />}
              <div className="flex flex-col items-center gap-1.5 text-center text-xs text-muted">
                {supportPhone && (
                  <a href={`tel:${supportPhone.replace(/[^\d+]/g, '')}`} className="inline-flex items-center gap-1.5 font-semibold text-brand-ink hover:underline">
                    <Phone className="size-3.5" /> Need help? Call {supportPhone}
                  </a>
                )}
                <p>
                  {tagline ?? storeName} · © {new Date().getFullYear()}
                </p>
              </div>
            </div>
          </div>
        </motion.section>
      </main>
    </div>
  );
}
