'use client';
import * as React from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { DateTime } from 'luxon';
import { CalendarOff, Plus, Trash2 } from 'lucide-react';
import { Alert, Badge, Button, Card, EmptyState, Field, Input, Select, Sheet, Skeleton, Switch, Textarea, cn } from '@barberflow/ui';
import { api } from '@/lib/api';
import { useI18n } from '@/lib/i18n';
import { errorKey } from '@/lib/errors';
import { todayIso, useFormat } from '@/lib/format';
import { useBarbers, useWorkspace } from '@/lib/workspace';
import { Interval, WeekEdit, WeeklyHoursEditor, intervalsFromWeek, weekFromIntervals } from '@/components/cabinet/weekly-hours-editor';
import type { BreakReason, CalendarBreak, CalendarException } from '@/components/cabinet/types';
import { formatHm, parseHm } from '@barberflow/shared';
import { TimeSelect } from '@/components/time-select';

export default function SchedulePage() {
  const { t } = useI18n();
  const ws = useWorkspace();
  const barbers = useBarbers();
  const options = (barbers.data ?? []).filter((b) => ws.isManager || b.id === ws.barberId);
  const [barberId, setBarberId] = React.useState<string | null>(ws.barberId);
  React.useEffect(() => { if (!barberId && options[0]) setBarberId(options[0].id); }, [barberId, options]);

  if (barbers.isLoading) return <Skeleton className="h-96" />;
  if (!barberId) return <EmptyState title={t('staff.empty')} />;
  return (
    <div className="bf-enter flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="bf-display text-[40px]">{t('schedule.title')}</h1>
        {options.length > 1 && (
          <Select value={barberId} onChange={(e) => setBarberId(e.target.value)} className="h-10 w-auto" aria-label={t('schedule.barber')}>
            {options.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
          </Select>
        )}
      </div>
      <HoursSection key={`h-${barberId}`} barberId={barberId} />
      <BreaksSection key={`b-${barberId}`} barberId={barberId} />
      <ExceptionsSection key={`e-${barberId}`} barberId={barberId} />
    </div>
  );
}

function HoursSection({ barberId }: { barberId: string }) {
  const { t } = useI18n();
  const { businessId } = useWorkspace();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['hours', barberId], queryFn: () => api<Interval[]>(`/businesses/${businessId}/barbers/${barberId}/working-hours`) });
  const [week, setWeek] = React.useState<WeekEdit | null>(null);
  const [state, setState] = React.useState<'idle' | 'saving' | 'saved' | string>('idle');
  React.useEffect(() => { if (q.data) setWeek(weekFromIntervals(q.data)); }, [q.data]);
  if (!week) return <Skeleton className="h-96" />;
  const intervals = intervalsFromWeek(week);
  async function save() {
    if (!intervals) return;
    setState('saving');
    try {
      await api(`/businesses/${businessId}/barbers/${barberId}/working-hours`, { method: 'PUT', body: { intervals } });
      setState('saved');
      qc.invalidateQueries({ queryKey: ['calendar'] });
      setTimeout(() => setState('idle'), 2000);
    } catch (e) { setState(t(errorKey(e))); }
  }
  return (
    <section>
      <div className="mb-3 flex items-center justify-between">
        <h2 className="bf-eyebrow">{t('schedule.weekly')}</h2>
        <Button onClick={save} disabled={!intervals} loading={state === 'saving'} data-testid="save-hours">{state === 'saved' ? t('common.saved') : t('common.save')}</Button>
      </div>
      {state !== 'idle' && state !== 'saving' && state !== 'saved' && <Alert tone="danger" className="mb-3">{state}</Alert>}
      <WeeklyHoursEditor value={week} onChange={setWeek} />
    </section>
  );
}

function ExceptionsSection({ barberId }: { barberId: string }) {
  const { t } = useI18n();
  const { businessId, timezone } = useWorkspace();
  const f = useFormat(timezone);
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['exceptions', barberId], queryFn: () => api<CalendarException[]>(`/businesses/${businessId}/barbers/${barberId}/exceptions`) });
  const [open, setOpen] = React.useState(false);
  const [type, setType] = React.useState<'DAY_OFF' | 'VACATION' | 'BLOCK'>('DAY_OFF');
  const [startDate, setStartDate] = React.useState(todayIso(timezone));
  const [endDate, setEndDate] = React.useState(todayIso(timezone));
  const [wholeDay, setWholeDay] = React.useState(true);
  const [from, setFrom] = React.useState('13:00');
  const [to, setTo] = React.useState('14:00');
  const [note, setNote] = React.useState('');
  const [error, setError] = React.useState<string | null>(null);
  const [warning, setWarning] = React.useState<number>(0);
  const [busy, setBusy] = React.useState(false);

  async function add() {
    const day = (d: string) => DateTime.fromISO(d, { zone: timezone });
    const s = wholeDay ? day(startDate).startOf('day') : day(startDate).set({ hour: +from.slice(0, 2), minute: +from.slice(3, 5) });
    const e = wholeDay ? day(type === 'BLOCK' ? startDate : endDate).plus({ days: 1 }).startOf('day') : day(startDate).set({ hour: +to.slice(0, 2), minute: +to.slice(3, 5) });
    if (e <= s) return setError(t('schedule.invalidRange'));
    setBusy(true);
    setError(null);
    try {
      const r = await api<{ affectedAppointments: number }>(`/businesses/${businessId}/barbers/${barberId}/exceptions`, {
        body: { type, startsAt: s.toUTC().toISO(), endsAt: e.toUTC().toISO(), note: note.trim() || null },
      });
      setWarning(r.affectedAppointments);
      setOpen(false);
      setNote('');
      qc.invalidateQueries({ queryKey: ['exceptions', barberId] });
      qc.invalidateQueries({ queryKey: ['calendar'] });
    } catch (err) { setError(t(errorKey(err))); } finally { setBusy(false); }
  }
  async function remove(id: string) {
    await api(`/businesses/${businessId}/barbers/${barberId}/exceptions/${id}`, { method: 'DELETE' });
    qc.invalidateQueries({ queryKey: ['exceptions', barberId] });
    qc.invalidateQueries({ queryKey: ['calendar'] });
  }

  return (
    <section>
      <div className="mb-3 flex items-center justify-between">
        <h2 className="bf-eyebrow">{t('breaks.oneOff')}</h2>
        <Button variant="outline" onClick={() => setOpen(true)} data-testid="add-exception"><Plus />{t('schedule.addException')}</Button>
      </div>
      {warning > 0 && <Alert tone="warning" className="mb-3">{t('schedule.affected', { n: warning })}</Alert>}
      {q.isLoading ? <Skeleton className="h-24" /> : !q.data?.length ? (
        <Card><EmptyState icon={CalendarOff} title={t('schedule.noExceptions')} className="py-8" /></Card>
      ) : (
        <Card className="divide-y divide-border">
          {q.data.map((e) => {
            const endIncl = new Date(new Date(e.endsAt).getTime() - 1);
            const sameDay = f.date(e.startsAt) === f.date(endIncl);
            const whole = f.time(e.startsAt) === '00:00' && f.time(e.endsAt) === '00:00';
            return (
              <div key={e.id} className="flex items-center gap-3 px-4 py-3">
                <Badge tone={e.type === 'VACATION' ? 'accent' : e.type === 'DAY_OFF' ? 'neutral' : 'warning'}>{t(`schedule.type_${e.type}`)}</Badge>
                <div className="min-w-0 flex-1 text-[14.5px]">
                  <p className="font-medium">
                    {sameDay ? f.dayMonth(e.startsAt) : `${f.dayMonth(e.startsAt)} – ${f.dayMonth(endIncl)}`}
                    {!whole && <span className="text-fg-muted"> · {f.timeRange(e.startsAt, e.endsAt)}</span>}
                  </p>
                  {e.note && <p className="truncate text-[13px] text-fg-muted">{e.note}</p>}
                </div>
                <Button variant="ghost" size="icon-sm" onClick={() => remove(e.id)} aria-label={t('common.delete')}><Trash2 /></Button>
              </div>
            );
          })}
        </Card>
      )}
      <Sheet open={open} onOpenChange={setOpen} title={t('schedule.addException')} closeLabel={t('common.close')}
        footer={<Button block size="lg" loading={busy} onClick={add} data-testid="save-exception">{t('common.save')}</Button>}>
        <div className="flex flex-col gap-3.5">
          {error && <Alert tone="danger">{error}</Alert>}
          <Field label={t('common.status')}>
            <Select value={type} onChange={(e) => { const v = e.target.value as typeof type; setType(v); setWholeDay(v !== 'BLOCK'); }}>
              {(['DAY_OFF', 'VACATION', 'BLOCK'] as const).map((x) => <option key={x} value={x}>{t(`schedule.type_${x}`)}</option>)}
            </Select>
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label={t('schedule.startDate')}><Input type="date" value={startDate} onChange={(e) => { setStartDate(e.target.value); if (e.target.value > endDate) setEndDate(e.target.value); }} /></Field>
            {type === 'VACATION' && <Field label={t('schedule.endDate')}><Input type="date" value={endDate} min={startDate} onChange={(e) => setEndDate(e.target.value)} /></Field>}
          </div>
          {type === 'BLOCK' && (
            <>
              <label className="flex items-center gap-3 text-[14.5px]"><Switch checked={wholeDay} onCheckedChange={setWholeDay} />{t('schedule.wholeDay')}</label>
              {!wholeDay && (
                <div className="grid grid-cols-2 gap-3">
                  <Field label={t('common.from')}><TimeSelect value={from} onChange={setFrom} className="w-full" /></Field>
                  <Field label={t('common.to')}><TimeSelect value={to} onChange={setTo} className="w-full" /></Field>
                </div>
              )}
            </>
          )}
          <Field label={t('common.note')} optionalText={t('common.optional')}><Textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} /></Field>
        </div>
      </Sheet>
    </section>
  );
}

const REASONS: BreakReason[] = ['NAMAZ', 'LUNCH', 'PERSONAL', 'OTHER'];
const ALL_DAYS = [1, 2, 3, 4, 5, 6, 7];

/** Recurring breaks (namaz, lunch…): clients can't book them, the barber edits them when they shift. */
function BreaksSection({ barberId }: { barberId: string }) {
  const { t } = useI18n();
  const { businessId, timezone } = useWorkspace();
  const f = useFormat(timezone);
  const qc = useQueryClient();
  const base = `/businesses/${businessId}/barbers/${barberId}/breaks`;
  const q = useQuery({ queryKey: ['breaks', barberId], queryFn: () => api<CalendarBreak[]>(base) });
  const [edit, setEdit] = React.useState<CalendarBreak | 'new' | null>(null);
  const [reason, setReason] = React.useState<BreakReason>('NAMAZ');
  const [days, setDays] = React.useState<number[]>(ALL_DAYS);
  const [from, setFrom] = React.useState('12:20');
  const [to, setTo] = React.useState('12:40');
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [warning, setWarning] = React.useState<string | null>(null);

  function open(b: CalendarBreak | 'new') {
    setEdit(b);
    setError(null);
    if (b === 'new') { setReason('NAMAZ'); setDays(ALL_DAYS); setFrom('12:20'); setTo('12:40'); }
    else { setReason(b.reason); setDays(b.weekdays); setFrom(formatHm(b.startMin)); setTo(formatHm(b.endMin)); }
  }
  const daysText = (d: number[]) => (d.length === 7 ? t('breaks.everyDay') : d.map((x) => f.weekdayShort(x)).join(', '));
  const refresh = () => { qc.invalidateQueries({ queryKey: ['breaks', barberId] }); qc.invalidateQueries({ queryKey: ['calendar'] }); };

  async function save() {
    const startMin = parseHm(from) ?? 0;
    const endMin = parseHm(to) ?? 0;
    if (endMin <= startMin) return setError(t('schedule.invalidRange'));
    if (!days.length) return setError(t('breaks.days'));
    setBusy(true);
    setError(null);
    try {
      const body = { weekdays: days, startMin, endMin, reason };
      const r = edit === 'new' || !edit
        ? await api<{ affectedAppointments: number }>(base, { body })
        : await api<{ affectedAppointments: number }>(`${base}/${edit.id}`, { method: 'PUT', body });
      setWarning(r.affectedAppointments > 0 ? t('breaks.affected', { n: r.affectedAppointments }) : null);
      setEdit(null);
      refresh();
    } catch (e) { setError(t(errorKey(e))); } finally { setBusy(false); }
  }
  async function remove() {
    if (!edit || edit === 'new') return;
    setBusy(true);
    try { await api(`${base}/${edit.id}`, { method: 'DELETE' }); setEdit(null); refresh(); } finally { setBusy(false); }
  }

  return (
    <section>
      <div className="mb-1 flex items-center justify-between gap-3">
        <h2 className="bf-eyebrow">{t('breaks.recurringTitle')}</h2>
      </div>
      <p className="mb-3 text-[14px] text-fg-muted">{t('breaks.recurringHint')}</p>
      {warning && <Alert tone="warning" className="mb-3">{warning}</Alert>}
      {q.isLoading ? <Skeleton className="h-24" /> : (
        <div className="flex flex-col gap-2">
          {(q.data ?? []).map((b) => (
            <button key={b.id} type="button" onClick={() => open(b)} data-testid="break-item"
              className="grid min-h-14 grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded-md border-2 border-dashed border-border-strong bg-surface px-3.5 py-2 text-left hover:bg-surface-3">
              <span>
                <span className="block font-display text-[17px] font-semibold uppercase tracking-[0.04em]">{t(`breaks.reason_${b.reason}`)}</span>
                <span className="text-[13px] text-fg-muted">{daysText(b.weekdays)}</span>
              </span>
              <span className="bf-num text-[16px] font-bold">{formatHm(b.startMin)} – {formatHm(b.endMin)}</span>
            </button>
          ))}
          {!q.data?.length && <p className="rounded-md bg-surface px-3.5 py-3 text-[14px] text-fg-muted">{t('breaks.none')}</p>}
          <Button onClick={() => open('new')} className="font-display uppercase tracking-[0.08em]" data-testid="add-break"><Plus />{t('breaks.add')}</Button>
          {(q.data ?? []).some((b) => b.reason === 'NAMAZ') && <p className="text-[13px] text-fg-muted">{t('breaks.namazHint')}</p>}
        </div>
      )}
      <Sheet open={edit !== null} onOpenChange={(o) => !o && setEdit(null)} title={t('breaks.edit')} closeLabel={t('common.close')}
        footer={<div className="flex w-full gap-2">
          {edit && edit !== 'new' && <Button variant="outline" onClick={remove} disabled={busy} aria-label={t('breaks.remove')}><Trash2 /></Button>}
          <Button block size="lg" loading={busy} onClick={save} data-testid="save-break">{t('common.save')}</Button>
        </div>}>
        <div className="flex flex-col gap-4">
          {error && <Alert tone="danger">{error}</Alert>}
          <fieldset>
            <legend className="bf-eyebrow mb-2">{t('breaks.reason')}</legend>
            <div className="grid grid-cols-2 gap-2">
              {REASONS.map((r) => (
                <button key={r} type="button" aria-pressed={reason === r} onClick={() => setReason(r)}
                  className={cn('h-12 rounded-md border-2 border-border-strong font-display text-[16px] uppercase tracking-[0.06em]', reason === r ? 'bg-primary text-primary-fg' : 'bg-surface')}>
                  {t(`breaks.reason_${r}`)}
                </button>
              ))}
            </div>
          </fieldset>
          <fieldset>
            <legend className="bf-eyebrow mb-2">{t('breaks.days')}</legend>
            <div className="grid grid-cols-7 gap-1.5">
              {ALL_DAYS.map((d) => (
                <button key={d} type="button" aria-pressed={days.includes(d)} onClick={() => setDays((cur) => (cur.includes(d) ? cur.filter((x) => x !== d) : [...cur, d].sort()))}
                  className={cn('h-11 rounded-md border-2 border-border-strong font-display text-[14px] uppercase', days.includes(d) ? 'bg-primary text-primary-fg' : 'bg-surface')}>
                  {f.weekdayShort(d)}
                </button>
              ))}
            </div>
          </fieldset>
          <div className="grid grid-cols-2 gap-2">
            <Field label={t('breaks.from')}><TimeSelect value={from} step={5} onChange={setFrom} className="bf-num h-12 w-full text-[18px] font-bold" /></Field>
            <Field label={t('breaks.to')}><TimeSelect value={to} step={5} onChange={setTo} className="bf-num h-12 w-full text-[18px] font-bold" /></Field>
          </div>
        </div>
      </Sheet>
    </section>
  );
}
