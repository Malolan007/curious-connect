import { supabase } from '@/lib/supabase'

export type RealtimeStatus = 'subscribed' | 'error'

interface Options {
  topic: string
  event: string
  /** Must match the private flag the database used in realtime.send(). Private channels need a signed-in user. */
  isPrivate: boolean
  onMessage: (payload: unknown) => void
  onStatus: (status: RealtimeStatus) => void
}

/**
 * Subscribes to one Broadcast channel and returns an unsubscribe function.
 * Broadcasts are only hints: callers must re-read the database when one arrives, and must keep a
 * fallback poll, because delivery is not guaranteed. supabase-js reconnects by itself; every
 * (re)subscription reports "subscribed" again so callers can re-sync.
 */
export function subscribeBroadcast(opts: Options): () => void {
  let cancelled = false
  let channel: ReturnType<typeof supabase.channel> | null = null

  const start = async () => {
    if (opts.isPrivate) {
      try { await supabase.realtime.setAuth() } catch { /* subscribing below will report the failure */ }
    }
    if (cancelled) return
    channel = supabase
      .channel(opts.topic, { config: { private: opts.isPrivate } })
      .on('broadcast', { event: opts.event }, (message) => opts.onMessage((message as { payload?: unknown }).payload))
      .subscribe((status) => {
        if (cancelled) return
        if (status === 'SUBSCRIBED') opts.onStatus('subscribed')
        else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') opts.onStatus('error')
      })
  }
  void start()

  return () => {
    cancelled = true
    if (channel) void supabase.removeChannel(channel)
  }
}

export const stateTopic = (eventId: string) => `event:${eventId}:state`
export const responsesTopic = (eventId: string) => `event:${eventId}:responses`
