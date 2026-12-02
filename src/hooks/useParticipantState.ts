import { useCallback, useEffect, useRef, useState } from 'react'
import { stateTopic, subscribeBroadcast } from '@/lib/realtime'
import { getParticipantState, ParticipantApiError } from '@/services/participantService'
import type { ParticipantState } from '@/types/participant'

const BASE_MS = 3000          // poll interval while Realtime is not connected
const LIVE_MS = 17000         // safety-net poll while Realtime is connected
const HINT_DELAY_MS = 800     // random delay before re-reading after a broadcast, to spread database load
const HIDDEN_MS = 12000
const MAX_BACKOFF_MS = 15000

/**
 * Keeps a participant's view of the event fresh. The database is the source of truth, so every
 * poll returns the complete current state. That makes reconnecting trivial: the next successful
 * poll repairs anything that was missed while offline.
 */
export function useParticipantState(token: string, onSessionLost: () => void, eventId?: string) {
  const [state, setState] = useState<ParticipantState | null>(null)
  const [connected, setConnected] = useState(true)
  const [clockOffsetMs, setClockOffsetMs] = useState(0)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const failures = useRef(0)
  const lost = useRef(onSessionLost)
  lost.current = onSessionLost
  const stopped = useRef(false)
  const realtimeUp = useRef(false)
  const [realtime, setRealtime] = useState(false)
  const tickRef = useRef<() => Promise<void>>(async () => {})

  const schedule = useCallback((ms: number) => {
    clearTimeout(timer.current)
    if (!stopped.current) timer.current = setTimeout(() => void tickRef.current(), ms)
  }, [])

  const tick = useCallback(async () => {
    if (stopped.current) return
    if (document.visibilityState === 'hidden') { schedule(HIDDEN_MS); return }
    try {
      const next = await getParticipantState(token)
      if (stopped.current) return
      failures.current = 0
      setState(next); setConnected(true)
      setClockOffsetMs(Date.parse(next.server_now) - Date.now())
      schedule((realtimeUp.current ? LIVE_MS : BASE_MS) + (Math.random() - 0.5) * 1000)
    } catch (e) {
      if (stopped.current) return
      if (e instanceof ParticipantApiError && e.code === 'session_not_found') { lost.current(); return }
      failures.current += 1
      setConnected(false)
      schedule(Math.min(MAX_BACKOFF_MS, 1000 * 2 ** failures.current))
    }
  }, [token, schedule])
  tickRef.current = tick

  useEffect(() => {
    stopped.current = false
    void tick()
    const wake = () => { if (document.visibilityState === 'visible') void tick() }
    document.addEventListener('visibilitychange', wake)
    window.addEventListener('online', wake)
    return () => {
      stopped.current = true; clearTimeout(timer.current)
      document.removeEventListener('visibilitychange', wake); window.removeEventListener('online', wake)
    }
  }, [tick])

  // Realtime: a broadcast only says "re-read your state". Every (re)subscription also re-syncs.
  useEffect(() => {
    if (!eventId) return
    let hintTimer: ReturnType<typeof setTimeout> | undefined
    const off = subscribeBroadcast({
      topic: stateTopic(eventId), event: 'state', isPrivate: false,
      onMessage: () => { clearTimeout(hintTimer); hintTimer = setTimeout(() => void tickRef.current(), Math.random() * HINT_DELAY_MS) },
      onStatus: (s) => {
        realtimeUp.current = s === 'subscribed'; setRealtime(s === 'subscribed')
        void tickRef.current()          // re-sync now and reschedule with the matching interval
      },
    })
    return () => { off(); clearTimeout(hintTimer); realtimeUp.current = false; setRealtime(false) }
  }, [eventId])

  return { state, connected, clockOffsetMs, realtime, refresh: tick }
}
