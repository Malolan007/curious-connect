import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { Check, Loader2, TriangleAlert } from 'lucide-react'
import { friendlyError } from '@/lib/participantErrors'
import { cn } from '@/lib/utils'
import { ParticipantApiError, submitResponse } from '@/services/participantService'

/** Token used by the builder's phone preview. Nothing is ever sent to the server with it. */
export const PREVIEW_TOKEN = 'preview-only'

/** Everything an activity panel needs besides its own slide. */
export interface PanelCtx {
  token: string
  open: boolean                         // accepting submissions right now
  mine: { count: number; payloads: Record<string, unknown>[] }
  name: string | null
  phaseOpenedAt: string | null
  clockOffsetMs: number
  refresh: () => Promise<void>
}

/** Sends one answer. Treats "already submitted" as success because the server is the source of truth. */
export function useSubmission(ctx: PanelCtx, slideId: string) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const submit = useCallback(async (payload: Record<string, unknown>): Promise<boolean> => {
    if (ctx.token === PREVIEW_TOKEN) { setError('This is only a preview.'); return false }
    setBusy(true); setError(null)
    try {
      await submitResponse(ctx.token, slideId, payload)
      await ctx.refresh()
      return true
    } catch (e) {
      const code = e instanceof ParticipantApiError ? e.code : 'unexpected'
      if (code === 'already_submitted') { await ctx.refresh(); return true }
      setError(friendlyError(code))
      if (code === 'slide_closed' || code === 'event_not_live' || code === 'time_up') await ctx.refresh()
      return false
    } finally { setBusy(false) }
  }, [ctx, slideId])
  return { busy, error, submit, clearError: () => setError(null) }
}

export function Notice({ tone = 'info', children }: { tone?: 'info' | 'ok' | 'warn' | 'error'; children: ReactNode }) {
  const styles = {
    info: 'bg-ink-2 text-white/80', ok: 'bg-go/15 text-[#7ee2b0]', warn: 'bg-warn/15 text-[#ffd27a]', error: 'bg-[#ff8da0]/10 text-[#ffb3c0]',
  }[tone]
  const Icon = tone === 'ok' ? Check : tone === 'warn' || tone === 'error' ? TriangleAlert : null
  return (
    <p role={tone === 'error' ? 'alert' : 'status'} className={cn('flex items-start gap-2 rounded-2xl p-3.5 text-sm', styles)}>
      {Icon && <Icon className="mt-0.5 size-4 shrink-0" aria-hidden />}<span>{children}</span>
    </p>
  )
}

export function SubmitButton({ busy, disabled, children, onClick }: { busy: boolean; disabled?: boolean; children: ReactNode; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} disabled={busy || disabled}
      className="flex w-full items-center justify-center gap-2 rounded-2xl bg-signal py-4 text-lg font-bold text-white transition-colors hover:bg-signal-dark disabled:opacity-40">
      {busy && <Loader2 className="size-5 animate-spin" aria-hidden />}{children}
    </button>
  )
}

/** Seconds left, counted against the server's clock so a wrong phone clock cannot cheat or lose time. */
export function useRemainingSeconds(ctx: PanelCtx, limit: number): number | null {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 250)
    return () => clearInterval(t)
  }, [])
  if (!ctx.phaseOpenedAt) return null
  const elapsed = (now + ctx.clockOffsetMs - Date.parse(ctx.phaseOpenedAt)) / 1000
  return Math.max(0, limit - elapsed)
}

export function optionButtonClass(selected: boolean, locked: boolean) {
  return cn(
    'flex w-full items-center gap-3 rounded-2xl border-2 px-5 py-4 text-left text-lg transition-colors',
    selected ? 'border-lilac bg-signal/30' : 'border-ink-3 bg-ink-2',
    !locked && !selected && 'active:border-lilac/70',
    locked && 'cursor-default opacity-90',
  )
}
