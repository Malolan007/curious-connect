import type { ReactNode } from 'react'

/** A 16:9 box that sizes its text with container units (cqw), for previews inside other layouts. */
export function StageFrame({ children, label }: { children: ReactNode; label?: string }) {
  return (
    <div role="img" aria-label={label} className="relative aspect-video w-full overflow-hidden rounded-2xl shadow-lg ring-1 ring-black/10 [container-type:size]">
      {children}
    </div>
  )
}
