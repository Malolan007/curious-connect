import type { ReactNode } from 'react'
import { Logo } from '@/components/common/Logo'
import { cn } from '@/lib/utils'

/** Mobile-first dark shell used by every participant screen. */
export function ParticipantLayout({ children, top = false }: { children: ReactNode; top?: boolean }) {
  return (
    <div className="flex min-h-dvh flex-col bg-ink text-white [padding-bottom:env(safe-area-inset-bottom)] [padding-top:env(safe-area-inset-top)]">
      <header className="px-6 pt-6"><Logo tone="light" /></header>
      <main className={cn('mx-auto flex w-full max-w-md flex-1 flex-col px-6 py-8', top ? 'justify-start' : 'justify-center')}>{children}</main>
    </div>
  )
}
