'use client';
import * as React from 'react';
import * as SwitchPrimitive from '@radix-ui/react-switch';
import { cn } from './cn';

export function Switch({ className, ...props }: React.ComponentProps<typeof SwitchPrimitive.Root>) {
  return (
    <SwitchPrimitive.Root
      className={cn(
        'peer inline-flex h-6 w-10 shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50 data-[state=checked]:bg-primary data-[state=unchecked]:bg-surface-3 border-border',
        className,
      )}
      {...props}
    >
      <SwitchPrimitive.Thumb className="pointer-events-none block size-5 rounded-full shadow-sm ring-0 transition-transform data-[state=checked]:bg-primary-fg data-[state=unchecked]:bg-fg-muted data-[state=checked]:translate-x-4 data-[state=unchecked]:translate-x-0" />
    </SwitchPrimitive.Root>
  );
}

export function Segmented<T extends string>({
  value, onChange, options, className, size = 'md',
}: { value: T; onChange: (v: T) => void; options: { value: T; label: React.ReactNode }[]; className?: string; size?: 'sm' | 'md' }) {
  return (
    <div role="tablist" className={cn('inline-flex rounded-xl border border-border bg-surface-2 p-1', className)}>
      {options.map((o) => (
        <button
          key={o.value}
          role="tab"
          type="button"
          aria-selected={o.value === value}
          onClick={() => onChange(o.value)}
          className={cn(
            'flex-1 rounded-md font-semibold transition-all duration-150',
            size === 'sm' ? 'px-2.5 py-1 text-[13px]' : 'px-3.5 py-1.5 text-[14px]',
            o.value === value ? 'bg-primary text-primary-fg shadow-sm' : 'text-fg-muted hover:text-fg',
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Avatar({ name, src, size = 44, className }: { name: string; src?: string | null; size?: number; className?: string }) {
  const initials = name.split(/\s+/).map((p) => p[0]).filter(Boolean).slice(0, 2).join('').toUpperCase();
  // Deterministic neutral tone per name (ink / greys only, red stays reserved for "now").
  const tones = [['#111111', '#F3F3F0'], ['#3A3A38', '#F3F3F0'], ['#D9D9D4', '#111111'], ['#6B6B66', '#FFFFFF'], ['#EAEAE5', '#111111']];
  const [bgTone, fgTone] = tones[[...name].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 997, 7) % tones.length];
  return src ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={src} alt="" width={size} height={size} className={cn('shrink-0 rounded-full object-cover', className)} style={{ width: size, height: size }} />
  ) : (
    <div
      aria-hidden
      className={cn('grid shrink-0 place-items-center rounded-full font-semibold', className)}
      style={{ width: size, height: size, fontSize: size * 0.36, background: bgTone, color: fgTone }}
    >
      {initials || '•'}
    </div>
  );
}

/** BARBERFLOW wordmark: condensed sign-board letters with a red full stop. */
export function Logo({ className, compact }: { className?: string; compact?: boolean }) {
  return (
    <span className={cn('inline-flex items-baseline font-display font-bold uppercase tracking-[0.04em] text-fg', className)} aria-label="BARBERFLOW">
      {compact ? (
        <span className="grid size-8 place-items-center rounded-md bg-primary text-[17px] text-primary-fg">B<span className="text-accent">.</span></span>
      ) : (
        <span className="text-[20px] leading-none">BARBERFLOW<span className="text-accent">.</span></span>
      )}
    </span>
  );
}

export function Stat({ label, value, hint, className }: { label: React.ReactNode; value: React.ReactNode; hint?: React.ReactNode; className?: string }) {
  return (
    <div className={cn('rounded-md border-2 border-border-strong bg-surface p-4', className)}>
      <p className="text-[13px] text-fg-muted">{label}</p>
      <p className="mt-1.5 font-display text-[28px] font-semibold leading-none tabular-nums">{value}</p>
      {hint && <p className="mt-2 text-[12px] leading-snug text-fg-subtle">{hint}</p>}
    </div>
  );
}
