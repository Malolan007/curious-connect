import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { useCallback, useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { QRCodeSVG } from 'qrcode.react'
import { ConfirmDialog } from '@/components/common/ConfirmDialog'
import { ExportMenu } from '@/components/common/ExportMenu'
import { PresenterControls } from '@/components/presentation/PresenterControls'
import { EventSettingsDialog } from '@/components/presentation/EventSettingsDialog'
import { LiveSlide } from '@/components/presentation/LiveSlide'
import { Stage } from '@/components/presentation/Stage'
import { useLiveEvent } from '@/hooks/useLiveEvent'
import { errorMessage, formatPin } from '@/lib/utils'
import { moderateResponse, setActiveSlide, setEventStatus, setPhase } from '@/services/eventService'
import type { SlidePhase } from '@/types/events'

function JoinPanel({ pin, large }: { pin: string; large?: boolean }) {
  const joinUrl = `${window.location.origin}${import.meta.env.BASE_URL}join?pin=${pin}`
  return (
    <div className={large ? 'grid grid-cols-[1.4fr_1fr] items-center gap-[4cqw] p-[6cqw]' : 'flex items-center gap-[3cqw] rounded-[2cqw] bg-ink/95 p-[3cqw] shadow-2xl ring-1 ring-white/20'}>
      <div>
        <p className={large ? 'text-[2.2cqw] text-lilac' : 'text-[1.8cqw] text-lilac'}>Join at {window.location.host}</p>
        <p className={`font-display font-bold leading-none tracking-tight ${large ? 'mt-[1cqw] text-[11cqw]' : 'mt-[0.6cqw] text-[6cqw]'}`}>{formatPin(pin)}</p>
      </div>
      <div className={`justify-self-center rounded-[1.5cqw] bg-white p-[1.5cqw]`}>
        <QRCodeSVG value={joinUrl} className={large ? 'size-[22cqw]' : 'size-[12cqw]'} marginSize={0} aria-label="QR code to join" />
      </div>
    </div>
  )
}

export default function LivePresentationPage() {
  const { eventId = '' } = useParams<{ eventId: string }>()
  const live = useLiveEvent(eventId)
  const { event, slides, activeIndex, activeSlide } = live
  const [busy, setBusy] = useState(false)
  const [actionError, setActionError] = useState<string | null>(null)
  const [qrShown, setQrShown] = useState(false)
  const [endOpen, setEndOpen] = useState(false)
  const [controlsVisible, setControlsVisible] = useState(true)
  const [moderating, setModerating] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const reduceMotion = useReducedMotion()

  // Hide the control bar after a few idle seconds, so the projected screen stays clean.
  useEffect(() => {
    let t: ReturnType<typeof setTimeout>
    const wake = () => { setControlsVisible(true); clearTimeout(t); t = setTimeout(() => setControlsVisible(false), 4000) }
    wake()
    window.addEventListener('mousemove', wake); window.addEventListener('keydown', wake); window.addEventListener('touchstart', wake)
    return () => { clearTimeout(t); window.removeEventListener('mousemove', wake); window.removeEventListener('keydown', wake); window.removeEventListener('touchstart', wake) }
  }, [])

  const act = useCallback(async (op: () => Promise<void>) => {
    setBusy(true); setActionError(null)
    try { await op(); await live.refresh() } catch (e) { setActionError(errorMessage(e)) } finally { setBusy(false) }
  }, [live])

  const goTo = useCallback((i: number) => {
    const target = slides[i]
    if (target && event?.status === 'live') void act(() => setActiveSlide(eventId, target.id))
  }, [slides, event?.status, eventId, act])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLElement && ['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName)) return
      if (e.key === 'ArrowRight' || e.key === 'PageDown') goTo(activeIndex + 1)
      if (e.key === 'ArrowLeft' || e.key === 'PageUp') goTo(activeIndex - 1)
      if (e.key.toLowerCase() === 'q') setQrShown((v) => !v)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [goTo, activeIndex])

  const phase = (p: SlidePhase) => void act(() => setPhase(eventId, p))
  const remove = (id: string) => void act(() => moderateResponse(id, 'removed'))
  useEffect(() => setModerating(false), [activeSlide?.id])
  const interactive = !!activeSlide && !['heading', 'text', 'image'].includes(activeSlide.type)
  const canModerate = activeSlide?.type === 'open_ended' || activeSlide?.type === 'qa'

  return (
    <Stage>
      {live.loading && <p className="absolute inset-0 grid place-items-center text-[2cqw] text-white/60">Loading…</p>}
      {live.missing && (
        <div className="absolute inset-0 grid place-items-center text-center">
          <div><p className="text-[2.4cqw]">This event was not found, or you do not own it.</p><Link to="/admin" className="mt-[2cqw] inline-block text-[1.8cqw] text-lilac underline">Back to presentations</Link></div>
        </div>
      )}

      {event && event.status === 'lobby' && <div className="absolute inset-0 grid content-center"><JoinPanel pin={event.pin} large /></div>}

      {event && (event.status === 'live' || event.status === 'paused') && activeSlide && (
        <>
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={activeSlide.id} className="absolute inset-0"
              initial={reduceMotion ? false : { opacity: 0, x: 48 }} animate={{ opacity: 1, x: 0 }}
              exit={reduceMotion ? undefined : { opacity: 0, x: -48 }} transition={{ duration: 0.22, ease: 'easeOut' }}
            >
              <LiveSlide slide={activeSlide} results={live.results} leaderboard={live.leaderboard} clockOffsetMs={live.clockOffsetMs} moderating={moderating} onRemove={remove} />
            </motion.div>
          </AnimatePresence>
          {event.status === 'paused' && <div className="absolute inset-0 grid place-items-center bg-ink/80 text-[4cqw] font-display font-bold">Paused</div>}
        </>
      )}

      {event && event.status === 'ended' && (
        <div className="absolute inset-0 grid place-items-center text-center">
          <div>
            <p className="font-display text-[6cqw] font-bold">Thank you!</p>
            <p className="mt-[1cqw] text-[2.2cqw] text-white/60">The event has ended.</p>
            <div className="mt-[3cqw] flex items-center justify-center gap-[2cqw]">
              <Link to="/admin" className="inline-block rounded-[1cqw] bg-signal px-[3cqw] py-[1.2cqw] text-[1.8cqw] font-bold">Back to presentations</Link>
              <ExportMenu eventId={event.id} pin={event.pin} placement="up"
                buttonClass="inline-flex items-center gap-2 rounded-[1cqw] bg-white/15 px-[3cqw] py-[1.2cqw] text-[1.8cqw] font-bold text-white hover:bg-white/25" />
            </div>
          </div>
        </div>
      )}

      {event && qrShown && event.status !== 'lobby' && event.status !== 'ended' && (
        <div className="absolute bottom-[3cqw] right-[3cqw]"><JoinPanel pin={event.pin} /></div>
      )}

      {event && event.status !== 'ended' && (
        <div className={`pointer-events-none absolute inset-x-0 bottom-[1.5cqw] flex justify-center px-[2cqw] transition-opacity duration-300 ${controlsVisible || actionError ? 'opacity-100' : 'opacity-0'}`}>
          <PresenterControls
            event={event} index={Math.max(activeIndex, 0)} total={slides.length} isInteractive={interactive}
            joined={live.joined} connected={live.connected} responses={live.responses} busy={busy} error={actionError ?? live.error} qrShown={qrShown}
            realtime={live.realtime} canModerate={canModerate} moderating={moderating} isQuiz={activeSlide?.type === 'quiz'}
            onStart={() => void act(() => setEventStatus(eventId, 'live'))}
            onPrev={() => goTo(activeIndex - 1)} onNext={() => goTo(activeIndex + 1)}
            onPause={() => void act(() => setEventStatus(eventId, 'paused'))} onResume={() => void act(() => setEventStatus(eventId, 'live'))}
            onEnd={() => setEndOpen(true)} onClose={() => phase('closed')} onReopen={() => phase('open')} onReveal={() => phase('revealed')}
            onToggleQr={() => setQrShown((v) => !v)} onToggleModerate={() => setModerating((m) => !m)} onOpenSettings={() => setSettingsOpen(true)}
          />
        </div>
      )}

      <EventSettingsDialog open={settingsOpen} eventId={eventId} onClose={() => setSettingsOpen(false)} />
      <ConfirmDialog
        open={endOpen} onClose={() => setEndOpen(false)} danger title="End this event?"
        message="Participants will be told the session has ended. You can edit the slides again afterwards."
        confirmLabel="End event" onConfirm={async () => { await setEventStatus(eventId, 'ended'); await live.refresh() }}
      />
    </Stage>
  )
}
