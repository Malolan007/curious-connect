import type { SlideConfigMap } from '@/lib/slideConfig'
import type { EventStatus, SlidePhase } from './events'
import type { SlideType } from './slides'

/** Slide as participants see it. Never includes the quiz answer. */
export type PublicSlide = { [K in SlideType]: { id: string; type: K; title: string; config: SlideConfigMap[K] } }[SlideType]

export interface QaQuestion {
  id: string
  text: string
  author: string | null
  upvotes: number
  mine: boolean
  voted: boolean
}

/** Present only after the presenter reveals a quiz slide. */
export interface QuizResult {
  answered: boolean
  correct: boolean
  /** Points earned on this question. */
  points: number
  correct_option: number | null
  total_points: number
  /** Null until the participant has a visible score. Ties share a rank. */
  rank: number | null
  players: number
}

/** Result of get_participant_state(). */
export interface ParticipantState {
  server_now: string
  event: { id: string; status: EventStatus; phase: SlidePhase; phase_opened_at: string | null; title: string }
  me: { id: string; name: string | null }
  slide: PublicSlide | null
  mine: { count: number; payloads: Record<string, unknown>[] } | null
  questions?: QaQuestion[]
  result?: QuizResult
}

export interface ParticipantSession {
  eventId: string
  participantId: string
  token: string
  name: string | null
  pin: string
  title: string
}
