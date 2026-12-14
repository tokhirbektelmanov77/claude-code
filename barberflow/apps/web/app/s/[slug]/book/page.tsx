'use client';
import * as React from 'react';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, ArrowRight, Info, Wallet } from 'lucide-react';
import { Alert, Avatar, Button, Card, Checkbox, Field, Input, Skeleton, Textarea, cn } from '@barberflow/ui';
import { normalizeUzPhone, type GuestBookingResult, type PublicBarber, type PublicBusiness, type SlotDto } from '@barberflow/shared';
import { SiteHeader } from '@/components/site-header';
import { ErrorState } from '@/components/states';
import { PhoneInput } from '@/components/phone-input';
import { DateCalendar } from '@/components/booking/date-calendar';
import { SlotGrid } from '@/components/booking/slot-grid';
import { api, ApiError, newIdempotencyKey } from '@/lib/api';
import { useI18n } from '@/lib/i18n';
import { rememberToken, saveContact, savedContact } from '@/lib/device-bookings';
import { localDateOf, useFormat } from '@/lib/format';
import { errorKey } from '@/lib/errors';
import { serviceName, usePublicBusiness } from '@/lib/public';

type Step = 'barber' | 'service' | 'time' | 'confirm';
const STEPS: Step[] = ['barber', 'service', 'time', 'confirm'];

function useBookingState() {
  const sp = useSearchParams();
  const router = useRouter();
  const state = { barber: sp.get('barber'), service: sp.get('service'), date: sp.get('date'), time: sp.get('time') };
  const set = React.useCallback(
    (patch: Partial<typeof state>, mode: 'push' | 'replace' = 'push') => {
      const next = new URLSearchParams(sp.toString());
      for (const [k, v] of Object.entries(patch)) {
        if (v) next.set(k, v);
        else next.delete(k);
      }
      const url = `?${next.toString()}`;
      if (mode === 'push') router.push(url, { scroll: true });
      else router.replace(url, { scroll: false });
    },
    [sp, router],
  );
  return [state, set] as const;
}

function BookingFlow() {
  const { slug } = useParams<{ slug: string }>();
  const { t } = useI18n();
  const router = useRouter();
  const business = usePublicBusiness(slug);
  const [s, set] = useBookingState();
  const b = business.data;

  const barber = b?.barbers.find((x) => x.id === s.barber) ?? null;
  const service = barber && s.service && barber.serviceIds.includes(s.service) ? b!.services.find((x) => x.id === s.service) ?? null : null;
  // A single-barber shop skips the barber step.
  React.useEffect(() => {
    if (b && !s.barber && b.barbers.length === 1) set({ barber: b.barbers[0].id }, 'replace');
  }, [b, s.barber, set]);

  const step: Step = !barber ? 'barber' : !service ? 'service' : !s.time ? 'time' : 'confirm';
  const stepIndex = STEPS.indexOf(step);
  const stepTitle = { barber: t('booking.chooseBarber'), service: t('booking.chooseService'), time: t('booking.chooseDateTime'), confirm: t('booking.summary') }[step];

  const goBack = () => {
    if (step === 'confirm') set({ time: null });
    else if (step === 'time') set({ service: null, date: null });
    else if (step === 'service' && b && b.barbers.length > 1) set({ barber: null });
    else router.push(`/s/${slug}`);
  };

  return (
    <main className="mx-auto max-w-xl px-4 pb-16">
      <div className="sticky top-16 z-10 -mx-4 border-b border-border bg-bg/95 px-4 pb-3 pt-4 backdrop-blur-md">
        <div className="flex items-center gap-2">
          <Button variant="ghost" size="icon" onClick={goBack} aria-label={t('common.back')} className="-ml-2.5"><ArrowLeft className="!size-5" /></Button>
          <div className="min-w-0 flex-1">
            <p className="bf-num truncate text-[12px] font-semibold uppercase tracking-[0.12em] text-fg-muted">{b?.name ?? '…'} · {t('booking.stepOf', { n: stepIndex + 1, total: STEPS.length })}</p>
            <h1 className="bf-display truncate text-[30px]" data-testid="step-title">{stepTitle}</h1>
          </div>
        </div>
        <div className="mt-3 flex gap-1.5" aria-hidden>
          {STEPS.map((x, i) => (
            <div key={x} className={cn('h-1 flex-1 transition-colors duration-300', i <= stepIndex ? 'bg-accent' : 'bg-surface-3')} />
          ))}
        </div>
      </div>

      {business.isLoading && <div className="mt-2 flex flex-col gap-2.5">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-20" />)}</div>}
      {business.isError && <ErrorState error={business.error} onRetry={() => business.refetch()} />}
      {b && !b.acceptingBookings && <Alert tone="warning" className="mt-2">{t('booking.bookingClosed')}</Alert>}

      {b && b.acceptingBookings && (
        <div key={step} className="bf-enter mt-2">
          {step === 'barber' && <BarberStep b={b} onPick={(id) => set({ barber: id, service: null, date: null, time: null })} />}
          {step === 'service' && barber && <ServiceStep b={b} barber={barber} onPick={(id) => set({ service: id, date: null, time: null })} />}
          {step === 'time' && barber && service && (
            <TimeStep b={b} barberId={barber.id} serviceId={service.id} date={s.date} onDate={(d) => set({ date: d }, 'replace')} onTime={(time) => set({ time })} />
          )}
          {step === 'confirm' && barber && service && s.time && (
            <ConfirmStep b={b} barber={barber} serviceId={service.id} start={s.time} onSlotTaken={() => set({ time: null })} />
          )}
        </div>
      )}
    </main>
  );
}

function BarberStep({ b, onPick }: { b: PublicBusiness; onPick: (id: string) => void }) {
  const { t, locale } = useI18n();
  if (!b.barbers.length) return <p className="py-10 text-center text-fg-muted">{t('booking.noBarbers')}</p>;
  return (
    <div className="flex flex-col gap-2.5">
      {b.barbers.map((barber) => (
        <Card key={barber.id} interactive className="p-4">
          <div className="flex items-center gap-3.5">
            <Avatar name={barber.name} src={barber.photoUrl} size={56} />
            <div className="min-w-0 flex-1">
              <p className="font-display text-[22px] font-bold uppercase tracking-[0.04em]">{barber.name}</p>
              {barber.specialization && <p className="text-[13.5px] text-fg-muted">{barber.specialization}</p>}
            </div>
            <Button size="sm" onClick={() => onPick(barber.id)} data-testid={`choose-barber-${barber.slug}`}>{t('booking.select')}</Button>
          </div>
          {barber.serviceIds.length > 0 && (
            <div className="mt-3 flex flex-wrap gap-1.5">
              {b.services.filter((s) => barber.serviceIds.includes(s.id)).map((s) => (
                <span key={s.id} className="rounded border border-border bg-surface-2 px-2 py-0.5 text-[12.5px] text-fg-muted">{serviceName(s, locale)}</span>
              ))}
            </div>
          )}
        </Card>
      ))}
    </div>
  );
}

function ServiceStep({ b, barber, onPick }: { b: PublicBusiness; barber: PublicBarber; onPick: (id: string) => void }) {
  const { t, locale } = useI18n();
  const f = useFormat(b.timezone);
  const list = b.services.filter((s) => barber.serviceIds.includes(s.id));
  return (
    <>
      {/* The barber's sign: the page is about one person. */}
      <div className="mb-5 flex flex-col items-center border-b-2 border-border-strong pb-4 text-center">
        <Avatar name={barber.name} src={barber.photoUrl} size={64} />
        <p className="bf-display mt-2 text-[44px] leading-none" data-testid="barber-sign">{barber.name}</p>
        <p className="bf-num mt-1 text-[12px] font-semibold uppercase tracking-[0.16em] text-fg-muted">
          {[barber.specialization || t('booking.barber'), b.city].filter(Boolean).join(' · ')}
        </p>
      </div>
      <h2 className="bf-eyebrow mb-1 text-accent!">{t('booking.priceList')}</h2>
      {list.length === 0 ? (
        <p className="py-10 text-center text-fg-muted">{t('booking.noServices')}</p>
      ) : (
        <ul className="flex flex-col">
          {list.map((s) => {
            const p = barber.prices[s.id] ?? { priceUzs: s.priceUzs, durationMin: s.durationMin };
            return (
              <li key={s.id}>
                <button type="button" onClick={() => onPick(s.id)} data-testid={`service-${s.id}`}
                  className="group flex min-h-14 w-full items-end py-2 text-left transition-colors hover:text-accent focus-visible:text-accent">
                  <span className="min-w-0">
                    <span className="block text-[17px] font-semibold">{serviceName(s, locale)}</span>
                    <span className="text-[13px] text-fg-muted">{f.duration(p.durationMin)}{s.description ? ` · ${s.description}` : ''}</span>
                  </span>
                  <span className="bf-leader" aria-hidden />
                  <span className="bf-num whitespace-nowrap text-[17px] font-bold">{f.money(p.priceUzs)}</span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
      <p className="mt-4 flex items-center gap-2 text-[13.5px] text-fg-muted"><Wallet className="size-4 shrink-0" />{t('booking.payOnSite')}</p>
    </>
  );
}

function TimeStep({
  b, barberId, serviceId, date, onDate, onTime,
}: { b: PublicBusiness; barberId: string; serviceId: string; date: string | null; onDate: (d: string) => void; onTime: (iso: string) => void }) {
  const { t } = useI18n();
  const f = useFormat(b.timezone);
  const dates = useQuery({
    queryKey: ['dates', barberId, serviceId],
    queryFn: () => api<{ dates: string[] }>(`/public/barbers/${barberId}/dates?serviceId=${serviceId}`),
  });
  // The chosen day lives in local state so the slot grid switches instantly; the URL (for the Back
  // button and shareable state) follows asynchronously. A picked time always belongs to `selected`.
  const [day, setDay] = React.useState<string | null>(date);
  const firstDate = dates.data?.dates[0] ?? null;
  const selected = day && dates.data?.dates.includes(day) ? day : firstDate;
  React.useEffect(() => {
    if (selected && selected !== date) onDate(selected);
  }, [selected, date, onDate]);
  const [picked, setPicked] = React.useState<{ day: string; start: string } | null>(null);
  const pickedStart = picked && picked.day === selected ? picked.start : null;
  const chooseDay = (d: string) => { setDay(d); setPicked(null); };
  const slots = useQuery({
    queryKey: ['slots', barberId, serviceId, selected],
    queryFn: () => api<{ slots: SlotDto[] }>(`/public/barbers/${barberId}/slots?serviceId=${serviceId}&date=${selected}`),
    enabled: Boolean(selected),
    refetchInterval: 60_000,
  });

  if (dates.isLoading) return <Skeleton className="h-80" />;
  if (dates.isError) return <ErrorState error={dates.error} onRetry={() => dates.refetch()} />;
  if (!dates.data?.dates.length) {
    return <Alert tone="info" title={t('booking.noDates')} />;
  }
  return (
    <div className="flex flex-col gap-5">
      <DateCalendar available={dates.data.dates} value={selected} onChange={chooseDay} timezone={b.timezone} horizonDays={b.bookingHorizonDays} />
      <section>
        <h2 className="bf-eyebrow mb-3">
          {t('booking.availableTime')}{selected && <span className="text-fg"> · {f.dateWeekday(selected)}</span>}
        </h2>
        {slots.isError ? (
          <ErrorState error={slots.error} onRetry={() => slots.refetch()} />
        ) : (
          <SlotGrid slots={slots.data?.slots} loading={slots.isLoading || slots.isFetching && !slots.data} value={pickedStart} onChange={(start) => selected && setPicked({ day: selected, start })} timezone={b.timezone} />
        )}
      </section>
      <div className="sticky bottom-0 z-10 -mx-4 mt-2 border-t border-border bg-bg/92 px-4 pb-[max(12px,env(safe-area-inset-bottom))] pt-3 backdrop-blur-md">
        <Button size="lg" variant="accent" block disabled={!pickedStart} onClick={() => pickedStart && onTime(pickedStart)} className="font-display text-[18px] uppercase tracking-[0.08em]" data-testid="time-continue">
          {pickedStart ? `${t('common.continue')} · ${f.time(pickedStart)}` : t('common.continue')}<ArrowRight />
        </Button>
      </div>
    </div>
  );
}

function ConfirmStep({
  b, barber, serviceId, start, onSlotTaken,
}: { b: PublicBusiness; barber: PublicBarber; serviceId: string; start: string; onSlotTaken: () => void }) {
  const { t, locale } = useI18n();
  const f = useFormat(b.timezone);
  const router = useRouter();
  const qc = useQueryClient();
  const service = b.services.find((s) => s.id === serviceId)!;
  const p = barber.prices[serviceId] ?? { priceUzs: service.priceUzs, durationMin: service.durationMin };
  const end = new Date(new Date(start).getTime() + p.durationMin * 60_000).toISOString();
  const [name, setName] = React.useState('');
  const [phone, setPhone] = React.useState('+998 ');
  const [note, setNote] = React.useState('');
  const [consent, setConsent] = React.useState(false);
  const [error, setError] = React.useState<{ code: string; text: string } | null>(null);
  const [busy, setBusy] = React.useState(false);
  // One key per confirmation screen: double taps and network retries can't create two bookings.
  const idemKey = React.useMemo(() => newIdempotencyKey(), []);

  // Prefill from the last booking on this device (convenience only).
  React.useEffect(() => {
    const c = savedContact();
    if (c.name) setName(c.name);
    if (c.phone) setPhone(c.phone);
  }, []);
  const normalizedPhone = normalizeUzPhone(phone);

  async function confirm() {
    setBusy(true);
    setError(null);
    try {
      const appt = await api<GuestBookingResult>('/public/bookings', {
        body: { barberId: barber.id, serviceId, startsAt: start, customerName: name.trim(), phone: normalizedPhone, note: note.trim() || null, consent: true },
        idempotencyKey: idemKey,
      });
      saveContact(name.trim(), phone);
      rememberToken(appt.manageToken);
      router.push(`/a/${appt.manageToken}?new=1`);
    } catch (e) {
      setBusy(false);
      if (e instanceof ApiError && (e.code === 'SLOT_TAKEN' || e.code === 'SLOT_UNAVAILABLE')) {
        qc.invalidateQueries({ queryKey: ['slots'] });
        qc.invalidateQueries({ queryKey: ['dates'] });
        setError({ code: 'SLOT_TAKEN', text: t('booking.slotTakenText') });
      } else {
        setError({ code: 'OTHER', text: t(errorKey(e)) });
      }
    }
  }

  const rows: [string, React.ReactNode][] = [
    [t('booking.barber'), barber.name],
    [t('booking.service'), `${serviceName(service, locale)} · ${f.duration(p.durationMin)}`],
    [t('booking.when'), <span key="w" data-testid="summary-when">{f.date(localDateOf(start, b.timezone))}, {f.timeRange(start, end)}</span>],
    [t('booking.address'), [b.city, b.address].filter(Boolean).join(', ') || '—'],
  ];

  return (
    <div className="flex flex-col gap-4">
      <section className="bf-ticket px-4 pb-4 pt-3" aria-label={t('booking.ticket')}>
        <div className="mb-2 flex items-baseline justify-between gap-3 border-b-2 border-border-strong pb-2">
          <span className="font-display text-[22px] font-bold uppercase tracking-[0.08em]">{t('booking.ticket')}</span>
          <span className="bf-num text-[12px] text-fg-muted">{t('booking.payOnSiteShort')}</span>
        </div>
        <dl className="grid grid-cols-[minmax(84px,auto)_minmax(0,1fr)] gap-x-3 gap-y-1.5 text-[14.5px]">
          {rows.map(([k, v]) => (
            <React.Fragment key={k}>
              <dt className="text-fg-muted">{k}</dt>
              <dd className="font-semibold">{v}</dd>
            </React.Fragment>
          ))}
          <dt className="pt-1 text-fg-muted">{t('booking.cost')}</dt>
          <dd className="bf-num pt-1 text-[19px] font-bold" data-testid="summary-price">{f.money(p.priceUzs)}</dd>
        </dl>
      </section>

      <div className="flex gap-2.5 rounded-md border border-border bg-surface p-3.5 text-[13.5px] text-fg-muted">
        <Info className="mt-0.5 size-4 shrink-0" />
        <div>
          <p className="font-medium text-fg">{t('booking.cancellationTitle')}</p>
          <p className="mt-0.5">{b.cancellationPolicy || t('booking.cancellationDefault', { hours: b.cancellationMinHours })}</p>
        </div>
      </div>

      {error && (
        <Alert
          tone={error.code === 'SLOT_TAKEN' ? 'warning' : 'danger'}
          title={error.code === 'SLOT_TAKEN' ? t('booking.slotTakenTitle') : undefined}
          action={error.code === 'SLOT_TAKEN' ? <Button size="sm" variant="outline" onClick={onSlotTaken} data-testid="choose-another">{t('booking.chooseAnother')}</Button> : undefined}
        >
          {error.text}
        </Alert>
      )}

      <Card className="flex flex-col gap-4 border-2 border-border-strong p-4 sm:p-5">
        <Field label={t('booking.yourName')} htmlFor="cname">
          <Input id="cname" value={name} onChange={(e) => setName(e.target.value)} autoComplete="given-name" maxLength={80} data-testid="customer-name" />
        </Field>
        <Field label={t('booking.yourPhone')} htmlFor="cphone" hint={t('booking.phoneHint')}
          error={phone.replace(/\D/g, '').length >= 12 && !normalizedPhone ? t('errors.INVALID_PHONE') : undefined}>
          <PhoneInput id="cphone" value={phone} onChange={setPhone} data-testid="customer-phone" />
        </Field>
        <Field label={t('common.note')} optionalText={t('common.optional')} htmlFor="cnote">
          <Textarea id="cnote" value={note} onChange={(e) => setNote(e.target.value)} placeholder={t('booking.notePlaceholder')} maxLength={300} rows={2} />
        </Field>
        <p className="flex items-center gap-2 text-[13.5px] text-fg-muted"><Wallet className="size-4 shrink-0" />{t('booking.payOnSite')}</p>
        <Checkbox checked={consent} onChange={(e) => setConsent(e.target.checked)} label={t('booking.consent')} data-testid="consent" />
        <Button size="lg" variant="accent" block className="font-display text-[19px] uppercase tracking-[0.08em]" onClick={confirm} loading={busy} disabled={!consent || !name.trim() || !normalizedPhone} data-testid="confirm-booking">
          {busy ? t('booking.confirming') : t('booking.confirmBooking')}
        </Button>
      </Card>
    </div>
  );
}

export default function BookPage() {
  return (
    <>
      <SiteHeader />
      <React.Suspense>
        <BookingFlow />
      </React.Suspense>
    </>
  );
}
