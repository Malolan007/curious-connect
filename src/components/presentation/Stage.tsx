import type { ReactNode } from 'react'

/**
 * 16:9 stage that scales to any screen. Children size text with container-query units
 * (cqw), so typography stays proportional on a laptop or a projector.
 */
export function Stage({ children }: { children: ReactNode }) {
  return (
    <div className="grid h-dvh w-screen place-items-center overflow-hidden bg-black">
      <div className="relative aspect-video max-h-full w-full max-w-[calc(100dvh*16/9)] overflow-hidden bg-ink text-white [container-type:size]">
        {children}
      </div>
    </div>
  )
}
