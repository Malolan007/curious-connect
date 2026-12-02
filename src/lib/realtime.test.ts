import { beforeEach, describe, expect, it, vi } from 'vitest'

const h = vi.hoisted(() => {
  const channels: Array<{ topic: string; opts: { config: { private: boolean } }; handlers: Record<string, (m: unknown) => void>; statusCb: ((s: string) => void) | null }> = []
  const setAuth = vi.fn(async () => {})
  const removeChannel = vi.fn()
  const channel = vi.fn((topic: string, opts: { config: { private: boolean } }) => {
    const ch = {
      topic, opts, handlers: {} as Record<string, (m: unknown) => void>, statusCb: null as ((s: string) => void) | null,
      on(_type: string, filter: { event: string }, cb: (m: unknown) => void) { ch.handlers[filter.event] = cb; return ch },
      subscribe(cb: (s: string) => void) { ch.statusCb = cb; return ch },
    }
    channels.push(ch); return ch
  })
  return { channels, setAuth, removeChannel, channel }
})
vi.mock('@/lib/supabase', () => ({ supabase: { channel: h.channel, removeChannel: h.removeChannel, realtime: { setAuth: h.setAuth } } }))
import { responsesTopic, stateTopic, subscribeBroadcast } from './realtime'

beforeEach(() => { h.channels.length = 0; h.setAuth.mockClear(); h.removeChannel.mockClear(); h.channel.mockClear() })
const flush = () => new Promise((r) => setTimeout(r, 0))

describe('subscribeBroadcast', () => {
  it('public channel: no auth step, config.private false, delivers the payload', async () => {
    const onMessage = vi.fn()
    subscribeBroadcast({ topic: 'event:1:state', event: 'state', isPrivate: false, onMessage, onStatus: () => {} })
    await flush()
    expect(h.setAuth).not.toHaveBeenCalled()
    expect(h.channels[0].opts.config.private).toBe(false)
    h.channels[0].handlers.state({ payload: { status: 'live' } })
    expect(onMessage).toHaveBeenCalledWith({ status: 'live' })
  })
  it('private channel: sets auth first, then subscribes privately', async () => {
    subscribeBroadcast({ topic: 'event:1:responses', event: 'response', isPrivate: true, onMessage: () => {}, onStatus: () => {} })
    await flush()
    expect(h.setAuth).toHaveBeenCalledTimes(1)
    expect(h.channels[0].opts.config.private).toBe(true)
    expect(h.setAuth.mock.invocationCallOrder[0]).toBeLessThan(h.channel.mock.invocationCallOrder[0])
  })
  it('maps channel status to subscribed or error, on every (re)subscription', async () => {
    const onStatus = vi.fn()
    subscribeBroadcast({ topic: 't', event: 'e', isPrivate: false, onMessage: () => {}, onStatus })
    await flush()
    const cb = h.channels[0].statusCb!
    cb('SUBSCRIBED'); cb('CHANNEL_ERROR'); cb('SUBSCRIBED'); cb('TIMED_OUT'); cb('CLOSED'); cb('JOINING')
    expect(onStatus.mock.calls.map((c) => c[0])).toEqual(['subscribed', 'error', 'subscribed', 'error', 'error'])
  })
  it('unsubscribing removes the channel and silences late callbacks', async () => {
    const onStatus = vi.fn(); const onMessage = vi.fn()
    const off = subscribeBroadcast({ topic: 't', event: 'e', isPrivate: false, onMessage, onStatus })
    await flush()
    off()
    expect(h.removeChannel).toHaveBeenCalledTimes(1)
    h.channels[0].statusCb!('SUBSCRIBED')
    expect(onStatus).not.toHaveBeenCalled()
  })
  it('cancelling before auth finishes never opens a channel', async () => {
    let release!: () => void
    h.setAuth.mockReturnValueOnce(new Promise<void>((r) => { release = r }))
    const off = subscribeBroadcast({ topic: 't', event: 'e', isPrivate: true, onMessage: () => {}, onStatus: () => {} })
    off(); release(); await flush()
    expect(h.channel).not.toHaveBeenCalled()
  })
  it('topic names match the database triggers', () => {
    expect(stateTopic('abc')).toBe('event:abc:state')
    expect(responsesTopic('abc')).toBe('event:abc:responses')
  })
})
