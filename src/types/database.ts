// Hand-written row types for Phase 1. Replace with `supabase gen types typescript` output once the
// project is linked (see README).
import type { SlideType } from './slides'
import type { EventStatus, SlidePhase } from './events'

export interface PresentationRow {
  id: string
  owner_id: string
  title: string
  description: string
  created_at: string
  updated_at: string
}

export interface SlideRow {
  id: string
  presentation_id: string
  position: number
  type: SlideType
  title: string
  config: Record<string, unknown>
}

export interface EventRow {
  id: string
  presentation_id: string
  pin: string
  status: EventStatus
  active_slide_id: string | null
  phase: SlidePhase
  created_at: string
}
