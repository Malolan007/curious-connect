import { useCallback } from 'react'
import { Link, Navigate, useNavigate } from 'react-router-dom'
import { Hourglass, Loader2, PartyPopper, Pause, WifiOff } from 'lucide-react'
import { ActivityScreen } from '@/components/participant/ActivityScreen'
import { ParticipantLayout } from '@/components/participant/ParticipantLayout'
import { useParticipantState } from '@/hooks/useParticipantState'
import { clearSession, currentSession } from '@/lib/participantSession'

export default function ParticipantPage() {
  const session = currentSession()
  const navigate = useNavigate()
  const leave = useCallback(() => { clearSession(); navigate('/', { replace: true }) }, [navigate])
  if (!session) return <Navigate to="/join" replace />
  return <Play token={session.token} eventId={session.eventId} title={session.title} name={session.name} onLeave={leave} />
}

function Play({ token, eventId, title, name, onLeave }: { token: string; eventId: string; title: string; name: string | null; onLeave: () => void }) {
  const { state, connected, clockOffsetMs, refresh } = useParticipantState(token, onLeave, eventId)
  const status = state?.event.status

  return (
    <ParticipantLayout top>
      <div className="mb-6 flex items-start justify-between gap-3 text-sm text-white/55">
        <p className="min-w-0 truncate"><span className="text-white/80">{title}</span>{name ? ` · ${name}` : ''}</p>
        <button type="button" onClick={onLeave} className="shrink-0 underline-offset-4 hover:text-white hover:underline">Leave</button>
      </div>

      {!connected && (
        <p role="status" className="mb-5 flex items-center gap-2 rounded-2xl bg-warn/15 p-3 text-sm text-[#ffd27a]">
          <WifiOff className="size-4 shrink-0" aria-hidden /> Reconnecting… your answers are safe.
        </p>
      )}

      {!state && <div className="grid flex-1 place-items-center"><Loader2 className="size-8 animate-spin text-lilac" aria-label="Connecting" /></div>}

      {state && status === 'lobby' && (
        <Centered icon={<Hourglass className="size-10 text-lilac" aria-hidden />} heading={name ? `You're in, ${name}!` : "You're in!"}>
          Waiting for the presenter to start. This screen updates by itself.
        </Centered>
      )}
      {state && status === 'paused' && (
        <Centered icon={<Pause className="size-10 text-lilac" aria-hidden />} heading="Paused">The presenter has paused the session. It will continue shortly.</Centered>
      )}
      {state && status === 'ended' && (
        <Centered icon={<PartyPopper className="size-10 text-lilac" aria-hidden />} heading="That's a wrap">
          This session has ended. Thanks for taking part!
          <Link to="/" onClick={() => clearSession()} className="mt-6 inline-block rounded-2xl bg-signal px-6 py-3 font-bold text-white">Join another session</Link>
        </Centered>
      )}
      {state && status === 'live' && <ActivityScreen state={state} token={token} clockOffsetMs={clockOffsetMs} refresh={async () => { await refresh() }} />}
    </ParticipantLayout>
  )
}

function Centered({ icon, heading, children }: { icon: React.ReactNode; heading: string; children: React.ReactNode }) {
  return (
    <div className="my-auto text-center">
      <div className="mx-auto mb-4 grid size-16 place-items-center rounded-full bg-ink-2">{icon}</div>
      <h1 className="font-display text-3xl font-bold">{heading}</h1>
      <p className="mt-3 text-white/70">{children}</p>
    </div>
  )
}
