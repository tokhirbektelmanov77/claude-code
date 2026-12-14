'use client';
import * as React from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Card } from '@barberflow/ui';
import { SiteHeader } from '@/components/site-header';
import { StaffAuth } from '@/components/staff-auth';
import { useI18n } from '@/lib/i18n';

function safeNext(v: string | null): string {
  // Only same-site relative paths: no open redirects.
  return v && v.startsWith('/') && !v.startsWith('//') ? v : '/app';
}

function LoginInner() {
  const { t } = useI18n();
  const router = useRouter();
  const next = safeNext(useSearchParams().get('next'));
  return (
    <main className="mx-auto flex max-w-md flex-col px-4 pb-16">
      <Card className="bf-enter mt-8 border-2 border-border-strong p-5 sm:p-7">
        <h1 className="bf-display text-[40px]">{t('auth.title')}</h1>
        <p className="mb-6 mt-1 text-[14.5px] text-fg-muted">{t('auth.subtitle')}</p>
        <StaffAuth onSuccess={(me) => router.replace(me.mustChangePassword ? '/account?change=1' : next === '/app' && !me.memberships.length ? '/onboarding' : next)} />
      </Card>
    </main>
  );
}

export default function LoginPage() {
  return (
    <>
      <SiteHeader minimal />
      <React.Suspense><LoginInner /></React.Suspense>
    </>
  );
}
