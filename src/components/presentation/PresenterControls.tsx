import { ChevronLeft, ChevronRight, Eye, Lock, Pause, Play, QrCode, Settings, ShieldX, Square, Unlock, Users } from 'lucide-react'
import { ExportMenu } from '@/components/common/ExportMenu'
import type { EventDetail } from '@/services/eventService'
import { cn } from '@/lib/utils'

interface Props {
  event: EventDetail
  index: number
  total: number
  isInteractive: boolean
  joined: number
  connected: number
  responses: number
  busy: boolean
  error: string | null
  qrShown: boolean
  realtime: boolean
  canModerate: boolean
  moderating: boolean
  isQuiz: boolean
  onStart: () => void
  onPrev: () => void
  onNext: () => void
  onPause: () => void
  onResume: () => void
  onEnd: () => void
  onClose: () => void
  onReopen: () => void
  onReveal: () => void
  onToggleQr: () => void
  onToggleModerate: () => void
  onOpenSettings: () => void
}

const btn = 'inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-sm font-semibold text-white transition-colors hover:bg-white/15 disabled:cursor-not-allowed disabled:opacity-40'

/** Floating presenter bar. Hides itself when idle so the projected screen stays clean. */
export function PresenterControls(p: Props) {
  const { event } = p
  const live = event.status === 'live'
  return (
    <div className="pointer-events-auto flex flex-col items-center gap-2" role="toolbar" aria-label="Presenter controls">
      {p.error && <p role="alert" className="rounded-xl bg-stop px-4 py-2 text-sm font-medium text-white">{p.error}</p>}
      <div className="flex flex-wrap items-center justify-center gap-1 rounded-2xl bg-black/80 p-1.5 shadow-2xl backdrop-blur">
        <span className={cn('size-2 rounded-full', p.realtime ? 'bg-go' : 'bg-warn')} title={p.realtime ? 'Realtime connected' : 'Realtime not connected: refreshing every 2 seconds'} role="img" aria-label={p.realtime ? 'Realtime connected' : 'Realtime not connected'} />
        <span className="flex items-center gap-1.5 px-3 text-sm text-white/80" title="Phones connected now / joined in total">
          <Users className="size-4" aria-hidden />{p.connected}<span className="text-white/40">/{p.joined}</span>
        </span>

        {event.status === 'lobby' && <button type="button" className={cn(btn, 'bg-signal hover:!bg-signal-dark')} disabled={p.busy} onClick={p.onStart}><Play className="size-4" aria-hidden /> Start event</button>}

        {(live || event.status === 'paused') && (
          <>
            <button type="button" className={btn} disabled={p.busy || !live || p.index <= 0} onClick={p.onPrev} aria-label="Previous slide"><ChevronLeft className="size-4" aria-hidden /></button>
            <span className="px-1 text-sm tabular-nums text-white/80">{p.index + 1} / {p.total}</span>
            <button type="button" className={btn} disabled={p.busy || !live || p.index >= p.total - 1} onClick={p.onNext} aria-label="Next slide"><ChevronRight className="size-4" aria-hidden /></button>
            <span className="mx-1 h-6 w-px bg-white/20" aria-hidden />
            {p.isInteractive && (
              <>
                <span className="px-1 text-xs text-white/60" aria-live="polite">{p.responses} {p.responses === 1 ? 'response' : 'responses'} · {event.phase === 'open' ? 'accepting' : event.phase === 'closed' ? 'closed' : 'results shown'}</span>
                {event.phase === 'open'
                  ? <button type="button" className={btn} disabled={p.busy || !live} onClick={p.onClose}><Lock className="size-4" aria-hidden /> Close</button>
                  : <button type="button" className={btn} disabled={p.busy || !live} onClick={p.onReopen}><Unlock className="size-4" aria-hidden /> Reopen</button>}
                <button type="button" className={btn} disabled={p.busy || !live || event.phase === 'revealed'} onClick={p.onReveal} title={p.isQuiz ? 'Show the correct answer' : 'Tell phones the results are on screen'}><Eye className="size-4" aria-hidden /> Reveal</button>
                {p.canModerate && <button type="button" className={cn(btn, p.moderating && 'bg-white/20')} aria-pressed={p.moderating} onClick={p.onToggleModerate}><ShieldX className="size-4" aria-hidden /> Moderate</button>}
              </>
            )}
            <span className="mx-1 h-6 w-px bg-white/20" aria-hidden />
            {live
              ? <button type="button" className={btn} disabled={p.busy} onClick={p.onPause}><Pause className="size-4" aria-hidden /> Pause</button>
              : <button type="button" className={btn} disabled={p.busy} onClick={p.onResume}><Play className="size-4" aria-hidden /> Resume</button>}
          </>
        )}

        <ExportMenu eventId={event.id} pin={event.pin} buttonClass={btn} placement="up" />
        <button type="button" className={btn} onClick={p.onOpenSettings} aria-label="Event settings"><Settings className="size-4" aria-hidden /></button>
        {event.status !== 'ended' && <button type="button" className={btn} aria-pressed={p.qrShown} onClick={p.onToggleQr}><QrCode className="size-4" aria-hidden /> Join code</button>}
        {event.status !== 'ended' && <button type="button" className={cn(btn, 'hover:!bg-stop/80')} disabled={p.busy} onClick={p.onEnd}><Square className="size-4" aria-hidden /> End</button>}
      </div>
    </div>
  )
}
