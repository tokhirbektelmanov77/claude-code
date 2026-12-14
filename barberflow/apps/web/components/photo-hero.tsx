import * as React from 'react';
import { cn } from '@barberflow/ui';

/**
 * Page header block. With a real photo (a business cover uploaded by the owner) the photo fills the
 * block under a light scrim that keeps the text readable. Without one it is a plain sign-board
 * block: no stock or generated imagery stands in for real work.
 */
export function PhotoHero({ src, className, children }: { src?: string | null; className?: string; children: React.ReactNode }) {
  return (
    <section className={cn('relative isolate flex flex-col justify-end overflow-hidden border-b-2 border-border-strong bg-bg', className)}>
      {src && (
        <>
          {/* eslint-disable-next-line @next/next/no-img-element -- covers may come from any owner-provided URL */}
          <img src={src} alt="" aria-hidden fetchPriority="high" className="absolute inset-0 -z-20 size-full object-cover object-center" />
          <div className="bf-scrim absolute inset-0 -z-10" aria-hidden />
        </>
      )}
      {children}
    </section>
  );
}
