import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const api = vi.hoisted(() => ({ getParticipantState: vi.fn() }))
vi.mock('@/services/participantService', async () => {
  const actual = await vi.importActual<typeof import('@/services/participantService')>('@/services/participantService')
  return { ...actual, getParticipantState: api.getParticipantState }
})
import { ParticipantApiError } from '@/services/participantService'
import { useParticipantState } from './useParticipantState'

const snapshot = (status = 'live') => ({
  server_now: new Date(Date.now() + 5000).toISOString(),
  event: { id: 'e', status, phase: 'open', phase_opened_at: null, title: 'T' }, me: { id: 'p', name: null }, slide: null, mine: null,
})
const flush = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms) })

beforeEach(() => { vi.useFakeTimers(); api.getParticipantState.mockReset() })
afterEach(() => vi.useRealTimers())

describe('useParticipantState', () => {
  it('loads state immediately, keeps polling, and measures the server clock offset', async () => {
    api.getParticipantState.mockResolvedValue(snapshot())
    const { result, unmount } = renderHook(() => useParticipantState('tok', () => {}))
    await flush(10)
    expect(result.current.state?.event.status).toBe('live')
    expect(result.current.connected).toBe(true)
    expect(result.current.clockOffsetMs).toBeGreaterThan(4000)
    expect(api.getParticipantState).toHaveBeenCalledTimes(1)
    await flush(4000)
    expect(api.getParticipantState.mock.calls.length).toBeGreaterThanOrEqual(2)
    unmount()
    const calls = api.getParticipantState.mock.calls.length
    await flush(10000)
    expect(api.getParticipantState.mock.calls.length).toBe(calls)    // stops on unmount
  })

  it('reports being offline, backs off, and recovers by itself with fresh state', async () => {
    api.getParticipantState.mockResolvedValueOnce(snapshot('live'))
    const { result } = renderHook(() => useParticipantState('tok', () => {}))
    await flush(10)
    api.getParticipantState.mockRejectedValue(new ParticipantApiError('network'))
    await flush(4000)
    expect(result.current.connected).toBe(false)
    expect(result.current.state).not.toBeNull()                 // keeps showing the last known state
    api.getParticipantState.mockResolvedValue(snapshot('paused'))
    await flush(5000)
    expect(result.current.connected).toBe(true)
    expect(result.current.state?.event.status).toBe('paused')   // missed change is repaired by the next poll
  })

  it('tells the page when the session no longer exists, and stops polling', async () => {
    const lost = vi.fn()
    api.getParticipantState.mockRejectedValue(new ParticipantApiError('session_not_found'))
    renderHook(() => useParticipantState('tok', lost))
    await flush(10)
    expect(lost).toHaveBeenCalledTimes(1)
    await flush(20000)
    expect(api.getParticipantState).toHaveBeenCalledTimes(1)
  })

  it('refreshes at once when the phone comes back online', async () => {
    api.getParticipantState.mockResolvedValue(snapshot())
    renderHook(() => useParticipantState('tok', () => {}))
    await flush(10)
    const before = api.getParticipantState.mock.calls.length
    await act(async () => { window.dispatchEvent(new Event('online')); await vi.advanceTimersByTimeAsync(10) })
    expect(api.getParticipantState.mock.calls.length).toBe(before + 1)
  })
})
