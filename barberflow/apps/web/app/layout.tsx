import type { Metadata, Viewport } from 'next';
import { IBM_Plex_Mono, IBM_Plex_Sans, Oswald } from 'next/font/google';
import { cookies } from 'next/headers';
import { Providers } from './providers';
import { LOCALE_COOKIE } from '@/lib/i18n-constants';
import { themeInitScript } from '@/lib/theme-script';
import { isLocale } from '@barberflow/shared';
import './globals.css';

// Self-hosted at build time by next/font; Cyrillic for Russian, latin-ext for Uzbek (o‘, g‘).
const plexSans = IBM_Plex_Sans({ subsets: ['latin', 'latin-ext', 'cyrillic'], weight: ['400', '500', '600', '700'], variable: '--font-plex-sans', display: 'swap' });
const plexMono = IBM_Plex_Mono({ subsets: ['latin', 'latin-ext', 'cyrillic'], weight: ['500', '600', '700'], variable: '--font-plex-mono', display: 'swap' });
const oswald = Oswald({ subsets: ['latin', 'latin-ext', 'cyrillic'], weight: ['500', '600', '700'], variable: '--font-oswald', display: 'swap' });

export const metadata: Metadata = {
  title: { default: 'BARBERFLOW — онлайн-запись к барберу', template: '%s · BARBERFLOW' },
  description: 'Онлайн-запись к барберам и в барбершопы Узбекистана. Barberga onlayn yozilish.',
  applicationName: 'BARBERFLOW',
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: '#F3F3F0',
  colorScheme: 'light dark',
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const store = await cookies();
  const raw = store.get(LOCALE_COOKIE)?.value;
  const locale = isLocale(raw) ? raw : 'ru';
  return (
    <html lang={locale === 'uz' ? 'uz-Latn' : 'ru'} data-theme="light" className={`${plexSans.variable} ${plexMono.variable} ${oswald.variable}`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
      </head>
      <body className="min-h-dvh">
        <Providers locale={locale}>{children}</Providers>
      </body>
    </html>
  );
}
