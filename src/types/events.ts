export type EventStatus = 'lobby' | 'live' | 'paused' | 'ended'
export type SlidePhase = 'hidden' | 'open' | 'closed' | 'revealed'

/** Payload of the `event:{id}:state` broadcast and of get_event_state(). Contains nothing secret. */
export interface EventState {
  status: EventStatus
  slideId: string | null
  phase: SlidePhase
  phaseOpenedAt: string | null
  serverNow: string
}
