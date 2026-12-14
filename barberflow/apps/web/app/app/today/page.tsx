'use client';
import * as React from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { DateTime } from 'luxon';
import { CalendarOff, Phone, Plus, Share2 } from 'lucide-react';
import { Button, EmptyState, Select, cn } from '@barberflow/ui';
import { formatHm, groupDigits } from '@barberflow/shared';
import type { AppointmentDto } from '@barberflow/shared';
import { api } from '@/lib/api';
import { useI18n } from '@/lib/i18n';
import { todayIso, useFormat } from '@/lib/format';
import { useWorkspace } from '@/lib/workspace';
import { dayRange, freeGaps, type Gap } from '@/lib/calendar';
import { TEAM_MODE } from '@/lib/mode';
import { ErrorState, ListSkeleton } from '@/components/states';
import { StatusBadge } from '@/components/status-badge';
import { AppointmentSheet } from '@/components/cabinet/appointment-sheet';
import { ManualBookingSheet } from '@/components/cabinet/manual-booking-sheet';
import { BlockTimeSheet } from '@/components/cabinet/block-time-sheet';
import type { BreakReason, CalendarFeed } from '@/components/cabinet/types';

type Row =
  | { kind: 'appt'; start: number; a: AppointmentDto }
  | { kind: 'gap'; start: number; g: Gap }
  | { kind: 'break'; start: number; end: number; reason: BreakReason | null; recurring: boolean; exceptionId?: string };

/**
 * The barber's working screen: what is happening now, who is next, where the free windows are.
 * Red is reserved for the client in the chair; free time is a dashed outline with a share button.
 */
export default function TodayPage() {
  const { t } = useI18n();
  const ws = useWorkspace();
  const f = useFormat(ws.timezone);
  const qc = useQueryClient();
  const date = todayIso(ws.timezone);
  const [barberId, setBarberId] = React.useState<string | null>(ws.barberId);
  const [openId, setOpenId] = React.useState<string | null>(null);
  const [manual, setManual] = React.useState(false);
  const [block, setBlock] = React.useState(false);
  const [done, setDone] = React.useState<string | null>(null);
  const [toast, setToast] = React.useState<string | null>(null);
  const [now, setNow] = React.useState(() => Date.now());
  React.useEffect(() => { const id = setInterval(() => setNow(Date.now()), 30_000); return () => clearInterval(id); }, []);

  const range = dayRange(date, ws.timezone);
  const feed = useQuery({
    queryKey: ['calendar', ws.businessId, 'today', barberId],
    queryFn: () => api<CalendarFeed>(`/businesses/${ws.businessId}/calendar?from=${encodeURIComponent(range.from)}&to=${encodeURIComponent(range.to)}${barberId ? `&barberId=${barberId}` : ''}`),
    refetchInterval: 60_000,
  });
  React.useEffect(() => {
    if (!barberId && feed.data?.barbers.length) setBarberId(feed.data.barbers[0].id);
  }, [barberId, feed.data]);

  const barber = feed.data?.barbers.find((b) => b.id === barberId) ?? feed.data?.barbers[0];
  const weekday = DateTime.fromISO(date, { zone: ws.timezone }).weekday;
  const dayStart = DateTime.fromISO(date, { zone: ws.timezone }).startOf('day');
  const at = (min: number) => dayStart.plus({ minutes: min }).toMillis();

  const appts = (feed.data?.appointments ?? []).filter((a) => a.barberId === barber?.id);
  const live = appts.filter((a) => a.status !== 'CANCELLED');
  const exceptions = (feed.data?.exceptions ?? []).filter((e) => e.barberId === barber?.id);
  const dayOffException = exceptions.find((e) => e.type !== 'BLOCK');
  const hours = barber?.workingHours.filter((h) => h.weekday === weekday) ?? [];
  const dayOff = !hours.length || Boolean(dayOffException);
  const gaps = feed.data && barber && !dayOff ? freeGaps(feed.data, barber, date, ws.timezone, new Date(now)) : [];
  const freeMin = gaps.reduce((s, g) => s + g.minutes, 0);
  const revenue = live.filter((a) => a.status !== 'NO_SHOW').reduce((s, a) => s + a.priceUzs, 0);
  const current = live.find((a) => a.status === 'CONFIRMED' && new Date(a.startsAt).getTime() <= now && now < new Date(a.endsAt).getTime());
  const next = live.find((a) => a.status === 'CONFIRMED' && new Date(a.startsAt).getTime() > now);
  const endOfDay = hours.length ? Math.max(...hours.map((h) => h.endMin)) : null;

  const rows: Row[] = [
    ...appts.map((a): Row => ({ kind: 'appt', start: new Date(a.startsAt).getTime(), a })),
    ...gaps.map((g): Row => ({ kind: 'gap', start: g.start.getTime(), g })),
    ...(barber?.breaks ?? []).filter((b) => b.weekdays.includes(weekday)).map((b): Row => ({ kind: 'break', start: at(b.startMin), end: at(b.endMin), reason: b.reason, recurring: true })),
    ...exceptions.filter((e) => e.type === 'BLOCK').map((e): Row => ({ kind: 'break', start: new Date(e.startsAt).getTime(), end: new Date(e.endsAt).getTime(), reason: e.reason, recurring: false, exceptionId: e.id })),
  ].sort((x, y) => x.start - y.start);

  async function complete(id: string) {
    setDone(id);
    try {
      await api(`/businesses/${ws.businessId}/appointments/${id}/status`, { body: { status: 'COMPLETED' } });
      qc.invalidateQueries({ queryKey: ['calendar'] });
    } finally { setDone(null); }
  }
  async function reopen(exceptionId: string) {
    if (!barber) return;
    await api(`/businesses/${ws.businessId}/barbers/${barber.id}/exceptions/${exceptionId}`, { method: 'DELETE' });
    qc.invalidateQueries({ queryKey: ['calendar'] });
  }
  async function share(g: Gap) {
    if (!barber) return;
    const url = `${window.location.origin}/b/${barber.slug}`;
    const text = t('today.shareText', { range: f.timeRange(g.start, g.end), url });
    try {
      if (navigator.share) { await navigator.share({ text }); return; }
      await navigator.clipboard.writeText(text);
      setToast(t('today.shareCopied'));
      setTimeout(() => setToast(null), 2500);
    } catch { /* the user closed the share dialog */ }
  }

  const minutesText = `${Math.floor(freeMin / 60)}:${String(Math.round(freeMin % 60)).padStart(2, '0')}`;
  const outline = 'h-11 rounded-md border-2 border-border-strong bg-surface px-3.5 font-display text-[15px] uppercase tracking-[0.06em] hover:bg-surface-3';

  return (
    <div className="bf-enter flex flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="bf-num text-[13px] font-semibold uppercase tracking-[0.08em] text-fg-muted">{f.dateWeekday(date)}</p>
          <h1 className="bf-display text-[44px]">{t('cabinet.today')}</h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {TEAM_MODE && ws.isManager && feed.data && feed.data.barbers.length > 1 && (
            <Select value={barber?.id ?? ''} onChange={(e) => setBarberId(e.target.value)} className="h-11 w-auto" aria-label={t('booking.barber')}>
              {feed.data.barbers.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
            </Select>
          )}
          <button type="button" className={outline} onClick={() => setBlock(true)} disabled={!barber} data-testid="close-time">{t('today.closeTime')}</button>
          <button type="button" className={cn(outline, 'inline-flex items-center gap-1.5')} onClick={() => setManual(true)} data-testid="new-appointment"><Plus className="size-4" />{t('today.newAppointment')}</button>
        </div>
      </div>

      {feed.isLoading ? <ListSkeleton /> : feed.isError ? <ErrorState error={feed.error} onRetry={() => feed.refetch()} /> : (
        <>
          <div className="grid grid-cols-3 rounded-md border-2 border-border-strong bg-surface" data-testid="day-summary">
            {[
              [String(live.length), t('today.statBookings')],
              [minutesText, t('today.statFree')],
              [groupDigits(revenue), t('today.statRevenue')],
            ].map(([v, l], i) => (
              <div key={l} className={cn('min-w-0 px-3 py-2.5', i < 2 && 'border-r border-border-strong')}>
                <p className="truncate font-display text-[26px] font-semibold leading-tight">{v}</p>
                <p className="text-[13px] text-fg-muted">{l}</p>
              </div>
            ))}
          </div>

          {dayOff ? (
            <div className="rounded-md border-2 border-dashed border-border-strong bg-surface"><EmptyState icon={CalendarOff} title={t('today.dayOff')} className="py-10" /></div>
          ) : rows.length === 0 ? (
            <div className="rounded-md bg-surface"><EmptyState icon={CalendarOff} title={t('today.noAppointments')} className="py-10" /></div>
          ) : (
            <ol className="flex flex-col gap-2" aria-label={t('today.list')}>
              {rows.map((r) => {
                if (r.kind === 'gap') {
                  return (
                    <li key={`g${r.start}`} className="flex items-center justify-between gap-3 rounded-md border-2 border-dashed border-border-strong px-3.5 py-2.5" data-testid="free-window">
                      <span>
                        <span className="block font-display text-[18px] font-semibold uppercase tracking-[0.04em]">{t('today.freeSlot')}</span>
                        <span className="bf-num text-[15px] font-semibold">{f.timeRange(r.g.start, r.g.end)}</span>
                      </span>
                      <Button onClick={() => share(r.g)} className="font-display uppercase tracking-[0.06em]"><Share2 />{t('today.share')}</Button>
                    </li>
                  );
                }
                if (r.kind === 'break') {
                  return (
                    <li key={`b${r.start}${r.exceptionId ?? ''}`} className="bf-hatch flex items-center justify-between gap-3 rounded-md border border-border px-3.5 py-2.5" data-testid="break-row">
                      <span>
                        <span className="block font-display text-[17px] font-semibold uppercase tracking-[0.04em]">{r.reason ? t(`breaks.reason_${r.reason}`) : t('schedule.type_BLOCK')}</span>
                        <span className="bf-num text-[14px] font-semibold">{f.timeRange(new Date(r.start), new Date(r.end))}{r.recurring && <span className="font-sans font-normal text-fg-muted"> · {t('today.every')}</span>}</span>
                      </span>
                      {r.exceptionId && <Button variant="outline" size="sm" onClick={() => reopen(r.exceptionId!)}>{t('today.reopen')}</Button>}
                    </li>
                  );
                }
                const a = r.a;
                if (a.id === current?.id) {
                  return (
                    <li key={a.id} className="flex flex-col gap-2 rounded-md bg-accent p-3.5 text-accent-fg" data-testid="in-chair">
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="font-display text-[14px] uppercase tracking-[0.12em]">{t('today.inChair')}</span>
                        <span className="bf-num text-[15px] font-semibold">{f.timeRange(a.startsAt, a.endsAt)}</span>
                      </div>
                      <div className="flex items-center justify-between gap-3">
                        <button type="button" onClick={() => setOpenId(a.id)} className="min-w-0 text-left">
                          <span className="block truncate font-display text-[30px] font-bold uppercase leading-tight">{a.customer?.name}</span>
                          <span className="block truncate text-[14px]">{a.serviceName} · {f.money(a.priceUzs)}</span>
                        </button>
                        {a.customer?.phone && (
                          <a href={`tel:${a.customer.phone}`} aria-label={t('today.callTo', { name: a.customer.name })} className="grid size-11 shrink-0 place-items-center rounded-full border-2 border-accent-fg"><Phone className="size-5" /></a>
                        )}
                      </div>
                      <button type="button" onClick={() => complete(a.id)} disabled={done === a.id} className="h-11 rounded bg-surface font-display text-[16px] font-semibold uppercase tracking-[0.08em] text-fg disabled:opacity-60" data-testid="mark-done">{t('today.markDone')}</button>
                    </li>
                  );
                }
                const past = a.status !== 'CONFIRMED';
                const isNext = a.id === next?.id && !current;
                return (
                  <li key={a.id}>
                    <button type="button" onClick={() => setOpenId(a.id)} data-testid={isNext ? 'next-client' : undefined}
                      className={cn('grid w-full grid-cols-[64px_minmax(0,1fr)_auto] items-center gap-3 rounded-md bg-surface px-3.5 py-2.5 text-left', past && 'text-fg-muted', isNext && 'border-2 border-border-strong', a.status === 'CANCELLED' && 'opacity-60')}>
                      <span>
                        <span className={cn('bf-num block text-[18px] font-bold', past && 'line-through')}>{f.time(a.startsAt)}</span>
                        {isNext && <span className="mt-0.5 inline-block rounded bg-primary px-1.5 py-px font-display text-[11px] uppercase tracking-[0.06em] text-primary-fg">{t('today.nextUp')}</span>}
                      </span>
                      <span className="min-w-0">
                        <span className="block truncate text-[16px] font-semibold text-fg">{a.customer?.name}</span>
                        <span className="block truncate text-[13px]">{a.serviceName}</span>
                      </span>
                      {past ? <StatusBadge status={a.status} /> : <span className="bf-num text-[14px] font-semibold">{groupDigits(a.priceUzs)}</span>}
                    </button>
                  </li>
                );
              })}
              {endOfDay != null && <li className="bf-num px-1 py-2 text-[13px] text-fg-muted">{t('today.endOfDay', { time: formatHm(endOfDay) })}</li>}
            </ol>
          )}
        </>
      )}
      {toast && <p role="status" className="fixed inset-x-4 bottom-24 z-40 mx-auto max-w-sm rounded-md bg-primary px-4 py-3 text-center text-[14px] text-primary-fg lg:bottom-8">{toast}</p>}
      <AppointmentSheet id={openId} onClose={() => setOpenId(null)} />
      <ManualBookingSheet open={manual} onOpenChange={setManual} defaultBarberId={barber?.id} />
      {barber && <BlockTimeSheet open={block} onOpenChange={setBlock} barberId={barber.id} date={date} />}
    </div>
  );
}
