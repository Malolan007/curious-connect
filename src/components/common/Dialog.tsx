import { useEffect, useRef, type ReactNode } from 'react'
import { X } from 'lucide-react'

interface DialogProps { open: boolean; onClose: () => void; title: string; children: ReactNode }

/** Modal built on the native <dialog> element: focus trapping, Escape to close, backdrop. */
export function Dialog({ open, onClose, title, children }: DialogProps) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const d = ref.current
    if (!d) return
    if (open && !d.open) d.showModal()
    if (!open && d.open) d.close()
  }, [open])

  return (
    <dialog
      ref={ref} onClose={onClose}
      onMouseDown={(e) => { if (e.target === ref.current) onClose() }}
      className="m-auto w-[min(92vw,30rem)] rounded-3xl border border-line bg-paper p-0 text-ink shadow-xl backdrop:bg-ink/60"
    >
      {open && (
        <div className="p-6">
          <div className="mb-4 flex items-start justify-between gap-4">
            <h2 className="font-display text-xl font-bold">{title}</h2>
            <button type="button" onClick={onClose} aria-label="Close" className="rounded-lg p-1 text-ink/50 hover:bg-mist hover:text-ink">
              <X className="size-5" aria-hidden />
            </button>
          </div>
          {children}
        </div>
      )}
    </dialog>
  )
}
