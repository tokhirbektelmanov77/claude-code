'use client';
import * as React from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { DateTime } from 'luxon';
import { AlertTriangle, Phone } from 'lucide-react';
import { Alert, Button, Field, Input, Sheet, cn } from '@barberflow/ui';
import { formatHm, parseHm } from '@barberflow/shared';
import { api } from '@/lib/api';
import { useI18n } from '@/lib/i18n';
import { errorKey } from '@/lib/errors';
import { useFormat } from '@/lib/format';
import { useWorkspace } from '@/lib/workspace';
import { dayRange } from '@/lib/calendar';
import { TimeSelect } from '@/components/time-select';
import { CancelSheet } from '@/components/booking/cancel-sheet';
import type { BreakReason, CalendarFeed } from './types';

type Choice = Exclude<BreakReason, 'OTHER'> | 'DAY_OFF';
const CHOICES: Choice[] = ['NAMAZ', 'LUNCH', 'PERSONAL', 'DAY_OFF'];
const QUICK = [20, 30, 60] as const;

/** Rounds the current local time up to the next 5 minutes, as a default start. */
function nextRound(tz: string): string {
  const now = DateTime.now().setZone(tz);
  const m = Math.min(23 * 60 + 55, Math.ceil((now.hour * 60 + now.minute) / 5) * 5);
  return formatHm(m);
}

/**
 * "Close time": namaz, lunch, personal time or a whole day off. A one-off close is a schedule
 * exception; "repeat every day" makes a recurring break instead. Bookings already inside the time
 * are listed with call / cancel buttons and are never cancelled automatically.
 */
export function BlockTimeSheet({ open, onOpenChange, barberId, date: initialDate }: { open: boolean; onOpenChange: (o: boolean) => void; barberId: string; date: string }) {
  const { t } = useI18n();
  const ws = useWorkspace();
  const f = useFormat(ws.timezone);
  const qc = useQueryClient();
  const [choice, setChoice] = React.useState<Choice>('NAMAZ');
  const [date, setDate] = React.useState(initialDate);
  const [from, setFrom] = React.useState('13:00');
  const [to, setTo] = React.useState('13:20');
  const [repeat, setRepeat] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [warning, setWarning] = React.useState<string | null>(null);
  const [cancelId, setCancelId] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!open) return;
    const start = nextRound(ws.timezone);
    setDate(initialDate);
    setChoice('NAMAZ');
    setFrom(start);
    setTo(formatHm(Math.min(24 * 60, (parseHm(start) ?? 0) + 20)));
    setRepeat(false);
    setError(null);
    setWarning(null);
  }, [open, initialDate, ws.timezone]);

  const range = dayRange(date, ws.timezone);
  const feed = useQuery({
    queryKey: ['calendar', ws.businessId, 'block', barberId, date],
    queryFn: () => api<CalendarFeed>(`/businesses/${ws.businessId}/calendar?from=${encodeURIComponent(range.from)}&to=${encodeURIComponent(range.to)}&barberId=${barberId}`),
    enabled: open,
  });

  const dayOff = choice === 'DAY_OFF';
  const fromMin = parseHm(from) ?? 0;
  const toMin = parseHm(to) ?? 0;
  const day = DateTime.fromISO(date, { zone: ws.timezone });
  const startsAt = dayOff ? day.startOf('day') : day.set({ hour: Math.floor(fromMin / 60), minute: fromMin % 60 });
  const endsAt = dayOff ? day.plus({ days: 1 }).startOf('day') : day.set({ hour: Math.floor(toMin / 60), minute: toMin % 60 });
  const valid = endsAt > startsAt;
  const conflicts = (feed.data?.appointments ?? []).filter((a) => a.barberId === barberId && a.status === 'CONFIRMED'
    && new Date(a.startsAt) < endsAt.toJSDate() && new Date(a.blockedUntil) > startsAt.toJSDate());

  function quick(min: number) {
    setTo(formatHm(Math.min(24 * 60, fromMin + min)));
  }

  async function submit() {
    if (!valid) return setError(t('schedule.invalidRange'));
    setBusy(true);
    setError(null);
    try {
      let affected = 0;
      if (!dayOff && repeat) {
        const r = await api<{ affectedAppointments: number }>(`/businesses/${ws.businessId}/barbers/${barberId}/breaks`, {
          body: { weekdays: [1, 2, 3, 4, 5, 6, 7], startMin: fromMin, endMin: toMin, reason: choice },
        });
        affected = r.affectedAppointments;
      } else {
        const r = await api<{ affectedAppointments: number }>(`/businesses/${ws.businessId}/barbers/${barberId}/exceptions`, {
          body: dayOff
            ? { type: 'DAY_OFF', startsAt: startsAt.toUTC().toISO(), endsAt: endsAt.toUTC().toISO() }
            : { type: 'BLOCK', reason: choice, startsAt: startsAt.toUTC().toISO(), endsAt: endsAt.toUTC().toISO() },
        });
        affected = r.affectedAppointments;
      }
      qc.invalidateQueries({ queryKey: ['calendar'] });
      qc.invalidateQueries({ queryKey: ['exceptions', barberId] });
      qc.invalidateQueries({ queryKey: ['breaks', barberId] });
      // A recurring break may cover bookings on future days: keep the sheet open to say so.
      if (affected > 0 && repeat) setWarning(t('breaks.affected', { n: affected }));
      else onOpenChange(false);
    } catch (e) {
      setError(t(errorKey(e)));
    } finally {
      setBusy(false);
    }
  }

  const label = dayOff ? t('breaks.submitDay') : t('breaks.submit', { range: `${from}–${to}` });
  const pill = 'h-12 rounded-md border-2 border-border-strong font-display text-[16px] uppercase tracking-[0.06em] transition-colors';

  return (
    <>
      <Sheet
        open={open && !cancelId}
        onOpenChange={onOpenChange}
        title={t('breaks.title')}
        closeLabel={t('common.close')}
        footer={<Button block size="lg" loading={busy} disabled={!valid} onClick={submit} className="font-display text-[18px] uppercase tracking-[0.08em]" data-testid="block-submit">{label}</Button>}
      >
        <div className="flex flex-col gap-5">
          {error && <Alert tone="danger">{error}</Alert>}
          {warning && <Alert tone="warning">{warning}</Alert>}

          <fieldset className="flex flex-col gap-2">
            <legend className="bf-eyebrow mb-2">{t('breaks.reason')}</legend>
            <div className="grid grid-cols-2 gap-2">
              {CHOICES.map((c) => (
                <button key={c} type="button" aria-pressed={choice === c} onClick={() => setChoice(c)} data-testid={`block-reason-${c}`}
                  className={cn(pill, choice === c ? 'bg-primary text-primary-fg' : 'bg-surface text-fg hover:bg-surface-3')}>
                  {c === 'DAY_OFF' ? t('breaks.dayOff') : t(`breaks.reason_${c}`)}
                </button>
              ))}
            </div>
          </fieldset>

          <div className="flex flex-col gap-3">
            <Field label={t('breaks.day')}><Input type="date" value={date} min={DateTime.now().setZone(ws.timezone).toISODate()!} onChange={(e) => e.target.value && setDate(e.target.value)} /></Field>
            {!dayOff && (
              <>
                <div className="grid grid-cols-2 gap-2">
                  <Field label={t('breaks.from')}><TimeSelect value={from} step={5} onChange={setFrom} className="bf-num h-14 w-full text-[22px] font-bold" data-testid="block-from" /></Field>
                  <Field label={t('breaks.to')}><TimeSelect value={to} step={5} onChange={setTo} className="bf-num h-14 w-full text-[22px] font-bold" data-testid="block-to" /></Field>
                </div>
                <div className="flex flex-wrap gap-2">
                  {QUICK.map((m) => (
                    <button key={m} type="button" onClick={() => quick(m)} aria-pressed={toMin - fromMin === m}
                      className={cn('bf-num h-11 rounded-md border-2 border-border-strong px-3 text-[14px] font-semibold', toMin - fromMin === m ? 'bg-primary text-primary-fg' : 'bg-surface')}>
                      {t(`breaks.q${m}`)}
                    </button>
                  ))}
                </div>
                <label className="flex min-h-11 items-center gap-3 text-[15px]">
                  <input type="checkbox" checked={repeat} onChange={(e) => setRepeat(e.target.checked)} className="size-[22px] accent-[var(--fg)]" data-testid="block-repeat" />
                  {t('breaks.repeatDaily')}
                </label>
              </>
            )}
          </div>

          {conflicts.length > 0 && (
            <section role="alert" className="flex flex-col gap-3 rounded-md border-2 border-accent bg-surface p-3.5" data-testid="block-conflicts">
              <p className="flex items-center gap-2 font-display text-[16px] uppercase tracking-[0.06em] text-danger">
                <AlertTriangle className="size-5" aria-hidden />{t('breaks.conflictTitle')}
              </p>
              {conflicts.map((a) => (
                <div key={a.id} className="flex flex-col gap-2">
                  <div className="flex items-baseline justify-between gap-3 text-[15px]">
                    <span className="min-w-0 truncate"><b>{a.customer?.name}</b> · {a.serviceName}</span>
                    <span className="bf-num font-bold">{f.time(a.startsAt)}</span>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    {a.customer?.phone ? (
                      <Button asChild variant="outline"><a href={`tel:${a.customer.phone}`}><Phone />{t('today.call')}</a></Button>
                    ) : <span />}
                    <Button variant="outline" onClick={() => setCancelId(a.id)}>{t('breaks.cancelBooking')}</Button>
                  </div>
                </div>
              ))}
              <p className="text-[13px] text-fg-muted">{t('breaks.conflictNote')}</p>
            </section>
          )}
        </div>
      </Sheet>
      {cancelId && (
        <CancelSheet
          open={Boolean(cancelId)}
          onOpenChange={(o) => !o && setCancelId(null)}
          endpoint={`/businesses/${ws.businessId}/appointments/${cancelId}/cancel`}
          onDone={() => { setCancelId(null); qc.invalidateQueries({ queryKey: ['calendar'] }); }}
        />
      )}
    </>
  );
}
