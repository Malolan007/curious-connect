import { Check, CircleAlert, Loader2, Pencil } from 'lucide-react'
import type { SaveState } from '@/hooks/useBuilder'

export function SaveStatus({ state, message }: { state: SaveState; message: string | null }) {
  const common = 'inline-flex items-center gap-1.5 text-sm'
  return (
    <p role="status" aria-live="polite" className={common}>
      {state === 'saved' && <><Check className="size-4 text-go" aria-hidden /><span className="text-ink/60">Saved</span></>}
      {state === 'saving' && <><Loader2 className="size-4 animate-spin text-signal" aria-hidden /><span className="text-ink/60">Saving…</span></>}
      {state === 'unsaved' && <><Pencil className="size-4 text-ink/50" aria-hidden /><span className="text-ink/60">Unsaved changes</span></>}
      {state === 'error' && <><CircleAlert className="size-4 text-stop" aria-hidden /><span className="max-w-[16rem] truncate font-medium text-stop" title={message ?? undefined}>{message ?? 'Could not save'}</span></>}
    </p>
  )
}
