import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const h = vi.hoisted(() => ({ getParticipantState: vi.fn(), subs: [] as Array<{ topic: string; isPrivate: boolean; onMessage: (p: unknown) => void; onStatus: (s: 'subscribed' | 'error') => void; off: ReturnType<typeof vi.fn> }> }))
vi.mock('@/services/participantService', async () => {
  const actual = await vi.importActual<typeof import('@/services/participantService')>('@/services/participantService')
  return { ...actual, getParticipantState: h.getParticipantState }
})
vi.mock('@/lib/realtime', async () => {
  const actual = await vi.importActual<typeof import('@/lib/realtime')>('@/lib/realtime')
  return { ...actual, subscribeBroadcast: (o: never) => { const off = vi.fn(); h.subs.push({ ...(o as object), off } as never); return off } }
})
import { useParticipantState } from './useParticipantState'

const snap = () => ({ server_now: new Date().toISOString(), event: { id: 'e', status: 'live', phase: 'open', phase_opened_at: null, title: 'T' }, me: { id: 'p', name: null }, slide: null, mine: null })
const flush = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms) })
beforeEach(() => { vi.useFakeTimers(); h.getParticipantState.mockReset().mockImplementation(async () => snap()); h.subs.length = 0 })
afterEach(() => vi.useRealTimers())

describe('useParticipantState with Realtime', () => {
  it('listens on the public state channel for this event', async () => {
    renderHook(() => useParticipantState('tok', () => {}, 'evt-1'))
    await flush(10)
    expect(h.subs).toHaveLength(1)
    expect(h.subs[0].topic).toBe('event:evt-1:state')
    expect(h.subs[0].isPrivate).toBe(false)
  })
  it('does not subscribe without an event id', async () => {
    renderHook(() => useParticipantState('tok', () => {}))
    await flush(10)
    expect(h.subs).toHaveLength(0)
  })
  it('while subscribed, the safety-net poll is slow; without Realtime it is fast', async () => {
    const { result } = renderHook(() => useParticipantState('tok', () => {}, 'evt-1'))
    await flush(10)
    h.subs[0].onStatus('subscribed'); await flush(10)
    expect(result.current.realtime).toBe(true)
    const base = h.getParticipantState.mock.calls.length
    await flush(10000)
    expect(h.getParticipantState.mock.calls.length).toBe(base)             // no 3 s polling while connected
    await flush(10000)
    expect(h.getParticipantState.mock.calls.length).toBeGreaterThan(base)  // but still a safety net (~17 s)
    h.subs[0].onStatus('error'); await flush(10)
    expect(result.current.realtime).toBe(false)
    const afterError = h.getParticipantState.mock.calls.length
    await flush(4500)
    expect(h.getParticipantState.mock.calls.length).toBeGreaterThan(afterError)   // fast polling again
  })
  it('a broadcast triggers a re-read within a second (delay spreads the load)', async () => {
    renderHook(() => useParticipantState('tok', () => {}, 'evt-1'))
    await flush(10); h.subs[0].onStatus('subscribed'); await flush(10)
    const base = h.getParticipantState.mock.calls.length
    h.subs[0].onMessage({ status: 'live' })
    expect(h.getParticipantState.mock.calls.length).toBe(base)             // not instant
    await flush(900)
    expect(h.getParticipantState.mock.calls.length).toBe(base + 1)
  })
  it('every (re)subscription re-syncs, so a missed broadcast is repaired', async () => {
    renderHook(() => useParticipantState('tok', () => {}, 'evt-1'))
    await flush(10)
    const base = h.getParticipantState.mock.calls.length
    h.subs[0].onStatus('error'); await flush(10)
    h.subs[0].onStatus('subscribed'); await flush(10)
    expect(h.getParticipantState.mock.calls.length).toBeGreaterThanOrEqual(base + 2)
  })
  it('unsubscribes on unmount', async () => {
    const { unmount } = renderHook(() => useParticipantState('tok', () => {}, 'evt-1'))
    await flush(10); unmount()
    expect(h.subs[0].off).toHaveBeenCalled()
  })
})
