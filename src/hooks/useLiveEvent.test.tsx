import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { newDraftSlide } from '@/lib/slideConfig'

const h = vi.hoisted(() => ({
  getEventDetail: vi.fn(), getResults: vi.fn(), listSlides: vi.fn(), getLeaderboard: vi.fn(),
  subs: [] as Array<{ topic: string; isPrivate: boolean; onMessage: (p: unknown) => void; onStatus: (s: 'subscribed' | 'error') => void; off: ReturnType<typeof vi.fn> }>,
}))
vi.mock('@/services/eventService', () => ({ getEventDetail: h.getEventDetail, getResults: h.getResults, getLeaderboard: h.getLeaderboard }))
vi.mock('@/services/slideService', () => ({ listSlides: h.listSlides }))
vi.mock('@/lib/realtime', async () => {
  const actual = await vi.importActual<typeof import('@/lib/realtime')>('@/lib/realtime')
  return { ...actual, subscribeBroadcast: (o: never) => { const off = vi.fn(); h.subs.push({ ...(o as object), off } as never); return off } }
})
import { useLiveEvent } from './useLiveEvent'

const slide = { ...newDraftSlide('poll', 'p1', 's1', 0), title: 'Q' }
const event = { id: 'e1', presentation_id: 'p1', pin: '123456', status: 'live', active_slide_id: 's1', phase: 'open', phase_opened_at: null }
const results = (n = 0) => ({ server_now: new Date(Date.now() + 3000).toISOString(), status: 'live', phase: 'open', phase_opened_at: null, joined: 5, connected: 4, slide_id: 's1', responses: n, respondents: n, type: 'poll', data: { counts: [n, 0] } })
const flush = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms) })
const sub = (suffix: string) => h.subs.find((s) => s.topic.endsWith(suffix))!

beforeEach(() => {
  vi.useFakeTimers(); h.subs.length = 0
  h.getEventDetail.mockReset().mockResolvedValue(event)
  h.getResults.mockReset().mockImplementation(async () => results(2))
  h.listSlides.mockReset().mockResolvedValue([slide])
  h.getLeaderboard.mockReset().mockResolvedValue({ server_now: '', players: 1, entries: [{ rank: 1, name: 'Asha', points: 900, correct: 1 }] })
})
afterEach(() => vi.useRealTimers())

describe('useLiveEvent', () => {
  it('loads event, results and slides; exposes counts and the server clock offset', async () => {
    const { result } = renderHook(() => useLiveEvent('e1'))
    await flush(10)
    expect(result.current.loading).toBe(false)
    expect(result.current.activeSlide?.id).toBe('s1')
    expect(result.current).toMatchObject({ joined: 5, connected: 4, responses: 2 })
    expect(result.current.clockOffsetMs).toBeGreaterThan(2000)
    expect(h.listSlides).toHaveBeenCalledTimes(1)
  })
  it('listens on the public state channel and the private responses channel', async () => {
    renderHook(() => useLiveEvent('e1')); await flush(10)
    expect(sub(':state')).toMatchObject({ topic: 'event:e1:state', isPrivate: false })
    expect(sub(':responses')).toMatchObject({ topic: 'event:e1:responses', isPrivate: true })
  })
  it('a state broadcast re-reads straight away', async () => {
    renderHook(() => useLiveEvent('e1')); await flush(10)
    const base = h.getResults.mock.calls.length
    sub(':state').onMessage({}); await flush(10)
    expect(h.getResults.mock.calls.length).toBe(base + 1)
  })
  it('a burst of response hints causes one refresh per throttle window, not one per hint', async () => {
    renderHook(() => useLiveEvent('e1')); await flush(10)
    const base = h.getResults.mock.calls.length
    for (let i = 0; i < 50; i++) sub(':responses').onMessage({ slide_id: 's1' })
    await flush(100); expect(h.getResults.mock.calls.length).toBe(base)       // waiting for the window
    await flush(400); expect(h.getResults.mock.calls.length).toBe(base + 1)   // one refresh for all 50
    sub(':responses').onMessage({}); await flush(450)
    expect(h.getResults.mock.calls.length).toBe(base + 2)                     // the next burst gets its own
  })
  it('polls every 2 s without Realtime, and only every 5 s once both channels are connected', async () => {
    const { result } = renderHook(() => useLiveEvent('e1')); await flush(10)
    let base = h.getResults.mock.calls.length
    await flush(4100); expect(h.getResults.mock.calls.length - base).toBeGreaterThanOrEqual(2)
    act(() => { sub(':state').onStatus('subscribed'); sub(':responses').onStatus('subscribed') }); await flush(10)
    expect(result.current.realtime).toBe(true)
    base = h.getResults.mock.calls.length
    await flush(4000); expect(h.getResults.mock.calls.length).toBe(base)
    await flush(1500); expect(h.getResults.mock.calls.length).toBeGreaterThan(base)
    act(() => sub(':responses').onStatus('error')); await flush(10)
    expect(result.current.realtime).toBe(false)
  })
  it('reports a missing event and read errors; unsubscribes on unmount', async () => {
    h.getEventDetail.mockResolvedValueOnce(null)
    const missing = renderHook(() => useLiveEvent('nope')); await flush(10)
    expect(missing.result.current.missing).toBe(true)
    h.getEventDetail.mockRejectedValueOnce(new Error('boom'))
    const failing = renderHook(() => useLiveEvent('e1')); await flush(10)
    expect(failing.result.current.error).toBe('boom')
    const { unmount } = renderHook(() => useLiveEvent('e1')); await flush(10)
    const offs = h.subs.slice(-2).map((s) => s.off)
    unmount()
    offs.forEach((o) => expect(o).toHaveBeenCalled())
  })

  it('fetches the leaderboard only for a revealed quiz, and drops it again afterwards', async () => {
    const quizResults = (phase: string) => ({ ...results(2), type: 'quiz', phase, data: { counts: [1, 1], correct: phase === 'revealed' ? 0 : null } })
    h.getResults.mockImplementation(async () => quizResults('open'))
    const { result } = renderHook(() => useLiveEvent('e1')); await flush(10)
    expect(result.current.leaderboard).toBeNull()
    expect(h.getLeaderboard).not.toHaveBeenCalled()

    h.getResults.mockImplementation(async () => quizResults('revealed'))
    sub(':state').onMessage({}); await flush(10)
    expect(h.getLeaderboard).toHaveBeenCalledWith('e1', 8)
    expect(result.current.leaderboard?.entries[0].name).toBe('Asha')

    h.getResults.mockImplementation(async () => quizResults('closed'))
    sub(':state').onMessage({}); await flush(10)
    expect(result.current.leaderboard).toBeNull()
  })
  it('a leaderboard failure does not break the live screen', async () => {
    h.getResults.mockImplementation(async () => ({ ...results(2), type: 'quiz', phase: 'revealed', data: { counts: [1, 1], correct: 0 } }))
    h.getLeaderboard.mockRejectedValue(new Error('nope'))
    const { result } = renderHook(() => useLiveEvent('e1')); await flush(10)
    expect(result.current.leaderboard).toBeNull()
    expect(result.current.error).toBeNull()
    expect(result.current.activeSlide?.id).toBe('s1')
  })})
