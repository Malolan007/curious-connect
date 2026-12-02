import { useEffect, useRef, useState } from 'react'
import { Download, Loader2 } from 'lucide-react'
import { downloadCsv } from '@/lib/csv'
import { errorMessage } from '@/lib/utils'
import { cn } from '@/lib/utils'
import { EXPORTS, exportCsv, exportFilename, type ExportKind } from '@/services/exportService'

interface Props {
  eventId: string
  pin: string
  /** Class for the trigger button, so the menu matches the bar or card it sits in. */
  buttonClass: string
  /** Where the menu opens relative to the button. */
  placement?: 'up' | 'down'
}

/** Owner-only CSV downloads for one event. Access is enforced by the database; this only calls it. */
export function ExportMenu({ eventId, pin, buttonClass, placement = 'down' }: Props) {
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState<ExportKind | null>(null)
  const [error, setError] = useState<string | null>(null)
  const root = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const away = (e: MouseEvent) => { if (!root.current?.contains(e.target as Node)) setOpen(false) }
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('mousedown', away); document.addEventListener('keydown', esc)
    return () => { document.removeEventListener('mousedown', away); document.removeEventListener('keydown', esc) }
  }, [open])

  const run = async (kind: ExportKind) => {
    setBusy(kind); setError(null)
    try {
      downloadCsv(exportFilename(kind, pin), await exportCsv(kind, eventId))
      setOpen(false)
    } catch (e) { setError(errorMessage(e)) } finally { setBusy(null) }
  }

  return (
    <div ref={root} className="relative">
      <button type="button" className={buttonClass} aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <Download className="size-4" aria-hidden /> Export
      </button>
      {open && (
        <div role="group" aria-label="Export data as CSV"
          className={cn('absolute right-0 z-30 w-56 rounded-2xl border border-line bg-paper p-1.5 text-ink shadow-xl', placement === 'up' ? 'bottom-full mb-2' : 'top-full mt-2')}>
          {(Object.keys(EXPORTS) as ExportKind[]).map((kind) => (
            <button key={kind} type="button" disabled={busy !== null} onClick={() => void run(kind)}
              className="flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-left text-sm font-medium hover:bg-mist disabled:opacity-50">
              {EXPORTS[kind].label}
              {busy === kind && <Loader2 className="size-4 animate-spin" aria-label="Preparing" />}
            </button>
          ))}
          {error && <p role="alert" className="px-3 py-2 text-xs text-stop">{error}</p>}
        </div>
      )}
    </div>
  )
}
