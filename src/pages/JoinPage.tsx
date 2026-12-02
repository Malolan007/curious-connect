import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { ArrowLeft, ArrowRight, Loader2 } from 'lucide-react'
import { ParticipantLayout } from '@/components/participant/ParticipantLayout'
import { JOIN_MESSAGES, friendlyError } from '@/lib/participantErrors'
import { clearSession, currentSession, saveSession } from '@/lib/participantSession'
import { pinSchema } from '@/lib/validation'
import { cn, formatPin } from '@/lib/utils'
import { ParticipantApiError, checkPin, joinEvent, sessionFromJoin } from '@/services/participantService'

const inputBase = 'w-full rounded-2xl border-2 border-ink-3 bg-ink-2 text-white placeholder:text-white/25 focus:border-lilac focus:outline-none'

export default function JoinPage() {
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const urlPin = (params.get('pin') ?? '').replace(/\D/g, '').slice(0, 6)
  const [step, setStep] = useState<'pin' | 'name'>('pin')
  const [pin, setPin] = useState(urlPin)
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const autoTried = useRef(false)

  const fail = (e: unknown) => setError(friendlyError(e instanceof ParticipantApiError ? e.code : 'unexpected'))

  const join = async (forPin: string, displayName: string) => {
    setBusy(true); setError(null)
    try {
      const r = await joinEvent(forPin, displayName.trim())
      if (!r.ok) { setError(JOIN_MESSAGES[r.reason] ?? friendlyError('unexpected')); if (r.reason === 'not_found') setStep('pin'); return }
      saveSession(sessionFromJoin(r, forPin))
      navigate('/play', { replace: true })
    } catch (e) { fail(e) } finally { setBusy(false) }
  }

  const verify = async (value: string) => {
    const parsed = pinSchema.safeParse(value)
    if (!parsed.success) { setError(JOIN_MESSAGES.invalid_pin); return }
    setBusy(true); setError(null)
    try {
      const r = await checkPin(parsed.data)
      if (!r.ok) { setError(JOIN_MESSAGES[r.reason] ?? friendlyError('unexpected')); return }
      if (r.allow_names) setStep('name'); else await join(parsed.data, '')
    } catch (e) { fail(e) } finally { setBusy(false) }
  }

  useEffect(() => {
    if (autoTried.current) return
    autoTried.current = true
    const existing = currentSession()
    if (existing && (!urlPin || urlPin === existing.pin)) { navigate('/play', { replace: true }); return }
    if (existing) clearSession()                         // scanning a different event's QR code
    if (urlPin.length === 6) void verify(urlPin)         // QR code: check the PIN straight away
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const onSubmit = (e: FormEvent) => {
    e.preventDefault()
    if (busy) return
    if (step === 'pin') void verify(pin); else void join(pin, name)
  }

  return (
    <ParticipantLayout>
      <h1 className="font-display text-4xl font-bold leading-tight">{step === 'pin' ? 'Join the session' : 'What should we call you?'}</h1>
      <p className="mt-3 text-lilac">
        {step === 'pin' ? "Enter the PIN shown on the presenter's screen." : `Joining ${formatPin(pin)}. Your name is optional and is shown with some answers.`}
      </p>

      <form onSubmit={onSubmit} className="mt-8 space-y-5" noValidate>
        {step === 'pin' ? (
          <div>
            <label htmlFor="pin" className="mb-2 block text-sm font-medium text-white/80">Event PIN</label>
            <input
              id="pin" inputMode="numeric" autoComplete="off" maxLength={6} placeholder="000000" value={pin} autoFocus
              aria-invalid={!!error} aria-describedby={error ? 'join-error' : undefined}
              onChange={(e) => { setPin(e.target.value.replace(/\D/g, '').slice(0, 6)); setError(null) }}
              className={cn(inputBase, 'px-4 py-4 text-center font-display text-5xl font-bold tracking-[0.3em]')}
            />
          </div>
        ) : (
          <div>
            <label htmlFor="name" className="mb-2 block text-sm font-medium text-white/80">Your name (optional)</label>
            <input
              id="name" maxLength={40} autoComplete="given-name" placeholder="e.g. Asha" value={name} autoFocus
              onChange={(e) => { setName(e.target.value); setError(null) }}
              className={cn(inputBase, 'px-4 py-3.5 text-lg')}
            />
          </div>
        )}
        {error && <p id="join-error" role="alert" className="rounded-xl bg-[#ff8da0]/10 p-3 text-sm text-[#ffb3c0]">{error}</p>}
        <button type="submit" disabled={busy || (step === 'pin' && pin.length !== 6)}
          className="flex w-full items-center justify-center gap-2 rounded-2xl bg-signal py-4 text-lg font-bold text-white transition-colors hover:bg-signal-dark disabled:opacity-50">
          {busy ? <Loader2 className="size-5 animate-spin" aria-hidden /> : null}
          {step === 'pin' ? 'Continue' : 'Join'} {!busy && <ArrowRight className="size-5" aria-hidden />}
        </button>
        {step === 'name' && (
          <button type="button" onClick={() => { setStep('pin'); setError(null) }} className="flex w-full items-center justify-center gap-2 py-2 text-sm text-white/60 hover:text-white">
            <ArrowLeft className="size-4" aria-hidden /> Use a different PIN
          </button>
        )}
      </form>

      <Link to="/admin" className="mt-10 text-sm text-white/50 underline-offset-4 hover:text-white hover:underline">Presenting? Sign in</Link>
    </ParticipantLayout>
  )
}
