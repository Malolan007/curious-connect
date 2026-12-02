import type { EventStatus, SlidePhase } from './events'

export interface WordCount { text: string; count: number }
export interface FeedItem { id: string; text: string; name: string | null; at: string }
export interface QaItem { id: string; text: string; author: string | null; upvotes: number; at: string }

interface Base {
  server_now: string
  status: EventStatus
  phase: SlidePhase
  phase_opened_at: string | null
  joined: number
  connected: number
  slide_id: string | null
  /** Visible responses (moderated ones excluded). */
  responses: number
  /** Distinct participants who answered. */
  respondents: number
}

/** Result of get_results(): aggregates only, never raw participant data beyond what the slide shows. */
export type SlideResults = Base & (
  | { type: null; data: null }
  | { type: 'heading' | 'text' | 'image'; data: null }
  | { type: 'poll' | 'multi_poll'; data: { counts: number[] } }
  | { type: 'quiz'; data: { counts: number[]; correct: number | null } }
  | { type: 'word_cloud'; data: { words: WordCount[] } }
  | { type: 'open_ended'; data: { items: FeedItem[] } }
  | { type: 'qa'; data: { items: QaItem[] } }
  | { type: 'scale'; data: { min: number; max: number; counts: number[]; average: number | null } }
  | { type: 'ranking'; data: { points: number[]; avg_position: Array<number | null> } }
)

export interface LeaderboardEntry { rank: number; name: string; points: number; correct: number }
/** Result of get_leaderboard(). Ties share a rank. */
export interface Leaderboard { server_now: string; players: number; entries: LeaderboardEntry[] }

export interface EventSettings { allow_names: boolean; profanity_filter: boolean; max_participants: number }
