'use client';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight } from 'lucide-react';
import { Button, Skeleton } from '@barberflow/ui';
import { monthlyPrice } from '@barberflow/shared';
import { SiteHeader } from '@/components/site-header';
import { useI18n } from '@/lib/i18n';
import { useFormat } from '@/lib/format';
import { api } from '@/lib/api';
import { TEAM_MODE } from '@/lib/mode';

interface Plan { id: string; code: string; name: string; pricing: 'FLAT' | 'PER_SEAT'; priceUzs: number; minSeats: number; maxSeats: number | null }

/** Landing for barbers: what the tool does, one price, and a live example of a barber's page. */
export default function Landing() {
  const { t } = useI18n();
  const f = useFormat();
  const plans = useQuery({ queryKey: ['plans'], queryFn: () => api<Plan[]>('/public/plans') });
  const shown = (plans.data ?? []).filter((p) => TEAM_MODE || p.pricing === 'FLAT');
  const features = [
    { n: '01', title: t('landing.f1Title'), text: t('landing.f1Text') },
    { n: '02', title: t('landing.f2Title'), text: t('landing.f2Text') },
    { n: '03', title: t('landing.f3Title'), text: t('landing.f3Text') },
  ];
  return (
    <>
      <SiteHeader />
      <main className="mx-auto max-w-5xl px-4">
        <section className="bf-enter border-b-2 border-border-strong pb-10 pt-10 sm:pb-14 sm:pt-16">
          <p className="bf-eyebrow">{t('landing.forBusiness')}</p>
          <h1 className="bf-display mt-3 text-[52px] sm:text-[96px]">
            {t('landing.heroTitle1')}<br /><span className="text-accent">{t('landing.heroTitle2')}</span>
          </h1>
          <p className="mt-5 max-w-xl text-[17px] leading-relaxed text-fg-muted sm:text-[19px]">{t('landing.heroText')}</p>
          <div className="mt-8 flex flex-col gap-3 sm:flex-row">
            <Button asChild size="lg" variant="accent" className="font-display text-[18px] uppercase tracking-[0.08em]">
              <Link href="/onboarding" data-testid="cta-start">{t('landing.ctaStart')}<ArrowRight /></Link>
            </Button>
            <Button asChild size="lg" variant="outline" className="font-display text-[18px] uppercase tracking-[0.06em]">
              <Link href="/b/aziz" data-testid="cta-demo">{t('landing.ctaDemo')}</Link>
            </Button>
          </div>
        </section>

        <section className="py-10 sm:py-14">
          <h2 className="bf-display max-w-3xl text-[34px] sm:text-[48px]">{t('landing.title')}</h2>
          <p className="mt-3 max-w-2xl text-[16px] leading-relaxed text-fg-muted">{t('landing.subtitle')}</p>
          <ol className="mt-8 grid gap-0 border-t-2 border-border-strong sm:grid-cols-3 sm:border-t-0">
            {features.map(({ n, title, text }) => (
              <li key={n} className="border-b border-border py-5 sm:border-b-0 sm:border-t-2 sm:border-t-border-strong sm:pr-6">
                <p className="bf-num text-[13px] font-bold text-accent">{n}</p>
                <h3 className="mt-1 font-display text-[22px] font-semibold uppercase tracking-[0.02em]">{title}</h3>
                <p className="mt-1.5 text-[15px] leading-relaxed text-fg-muted">{text}</p>
              </li>
            ))}
          </ol>
        </section>

        <section className="pb-16">
          <h2 className="bf-eyebrow text-accent!">{t('landing.pricingTitle')}</h2>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            {plans.isLoading && <Skeleton className="h-28" />}
            {shown.map((p) => (
              <div key={p.id} className="bf-ticket p-5">
                <div className="flex items-end">
                  <span className="font-display text-[22px] font-bold uppercase tracking-[0.06em]">{p.pricing === 'FLAT' ? t('landing.oneBarber') : p.name}</span>
                  <span className="bf-leader" aria-hidden />
                  <span className="bf-num text-[22px] font-bold">{f.money(p.priceUzs)}</span>
                </div>
                <p className="mt-2 text-[14px] text-fg-muted">
                  {t('common.perMonth')}{p.pricing === 'PER_SEAT' && ` · ${t('landing.perBarber')} · ${t('landing.minBarbers', { n: p.minSeats })}: ${f.money(monthlyPrice(p, 0))}`}
                </p>
              </div>
            ))}
          </div>
          <p className="mt-3 text-[14px] text-fg-muted">{t('landing.pricingNote')}</p>
        </section>
      </main>
      <footer className="border-t-2 border-border-strong py-8 text-center text-[13px] text-fg-muted"><span className="font-display uppercase tracking-[0.06em]">BARBERFLOW<span className="text-accent">.</span></span> · MVP</footer>
    </>
  );
}
