import { useCallback, useEffect, useRef, useState } from 'react'
import { responsesTopic, stateTopic, subscribeBroadcast } from '@/lib/realtime'
import type { Slide } from '@/lib/slideConfig'
import { errorMessage } from '@/lib/utils'
import { getEventDetail, getLeaderboard, getResults, type EventDetail } from '@/services/eventService'
import { listSlides } from '@/services/slideService'
import type { Leaderboard, SlideResults } from '@/types/results'

const FALLBACK_LIVE_MS = 5000      // Realtime connected: the poll is only a safety net
const FALLBACK_OFFLINE_MS = 2000   // Realtime not connected: poll faster
const HINT_THROTTLE_MS = 400       // at most one results refresh per window, however many hints arrive

/**
 * Presenter-side view of one event. Realtime broadcasts say "something changed"; this hook then re-reads
 * the database (event row and aggregated results). A slow poll keeps it correct if a broadcast is missed.
 */
export function useLiveEvent(eventId: string) {
  const [event, setEvent] = useState<EventDetail | null>(null)
  const [slides, setSlides] = useState<Slide[]>([])
  const [results, setResults] = useState<SlideResults | null>(null)
  const [leaderboard, setLeaderboard] = useState<Leaderboard | null>(null)
  const [clockOffsetMs, setClockOffsetMs] = useState(0)
  const [realtime, setRealtime] = useState({ state: false, responses: false })
  const [loading, setLoading] = useState(true)
  const [missing, setMissing] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const slidesLoaded = useRef(false)
  const throttle = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)

  const refresh = useCallback(async () => {
    try {
      const [ev, res] = await Promise.all([getEventDetail(eventId), getResults(eventId)])
      if (!ev) { setMissing(true); return }
      setEvent(ev); setResults(res)
      // The leaderboard is only fetched once a quiz answer is revealed. A failure here must not break the rest of the screen.
      setLeaderboard(res.type === 'quiz' && res.phase === 'revealed' ? await getLeaderboard(eventId, 8).catch(() => null) : null)
      setClockOffsetMs(Date.parse(res.server_now) - Date.now())
      if (!slidesLoaded.current) { setSlides(await listSlides(ev.presentation_id)); slidesLoaded.current = true }
      setError(null)
    } catch (e) { setError(errorMessage(e)) } finally { setLoading(false) }
  }, [eventId])

  const refreshSoon = useCallback(() => {
    if (throttle.current) return
    throttle.current = setTimeout(() => { throttle.current = undefined; void refresh() }, HINT_THROTTLE_MS)
  }, [refresh])

  useEffect(() => {
    const offState = subscribeBroadcast({
      topic: stateTopic(eventId), event: 'state', isPrivate: false,
      onMessage: () => void refresh(),
      onStatus: (s) => { setRealtime((r) => ({ ...r, state: s === 'subscribed' })); if (s === 'subscribed') void refresh() },
    })
    const offResponses = subscribeBroadcast({
      topic: responsesTopic(eventId), event: 'response', isPrivate: true,
      onMessage: refreshSoon,
      onStatus: (s) => { setRealtime((r) => ({ ...r, responses: s === 'subscribed' })); if (s === 'subscribed') void refresh() },
    })
    return () => { offState(); offResponses(); clearTimeout(throttle.current); throttle.current = undefined }
  }, [eventId, refresh, refreshSoon])

  const live = realtime.state && realtime.responses
  useEffect(() => {
    void refresh()
    const t = setInterval(() => { if (document.visibilityState === 'visible') void refresh() }, live ? FALLBACK_LIVE_MS : FALLBACK_OFFLINE_MS)
    return () => clearInterval(t)
  }, [refresh, live])

  const activeIndex = event?.active_slide_id ? slides.findIndex((s) => s.id === event.active_slide_id) : -1
  return {
    event, slides, activeIndex, activeSlide: activeIndex >= 0 ? slides[activeIndex] : null, results, leaderboard, clockOffsetMs,
    joined: results?.joined ?? 0, connected: results?.connected ?? 0, responses: results?.responses ?? 0,
    realtime: live, loading, missing, error, refresh,
  }
}
