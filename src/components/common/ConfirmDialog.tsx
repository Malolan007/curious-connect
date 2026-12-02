import { useState } from 'react'
import { Loader2 } from 'lucide-react'
import { Dialog } from './Dialog'
import { errorMessage } from '@/lib/utils'

interface Props {
  open: boolean
  title: string
  message: string
  confirmLabel: string
  danger?: boolean
  onConfirm: () => Promise<void>
  onClose: () => void
}

export function ConfirmDialog({ open, title, message, confirmLabel, danger, onConfirm, onClose }: Props) {
  const [working, setWorking] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const confirm = async () => {
    setWorking(true); setError(null)
    try { await onConfirm(); onClose() } catch (e) { setError(errorMessage(e)) } finally { setWorking(false) }
  }

  return (
    <Dialog open={open} onClose={onClose} title={title}>
      <p className="text-sm text-ink/70">{message}</p>
      {error && <p role="alert" className="mt-3 text-sm text-stop">{error}</p>}
      <div className="mt-6 flex justify-end gap-2">
        <button type="button" className="btn-quiet" onClick={onClose} disabled={working}>Cancel</button>
        <button type="button" onClick={() => void confirm()} disabled={working}
          className={danger ? 'btn bg-stop text-white hover:bg-stop/90' : 'btn-primary'}>
          {working && <Loader2 className="size-4 animate-spin" aria-hidden />}{confirmLabel}
        </button>
      </div>
    </Dialog>
  )
}
