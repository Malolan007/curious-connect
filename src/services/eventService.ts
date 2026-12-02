import { supabase } from '@/lib/supabase'
import type { EventStatus } from '@/types/events'
import type { EventSettings, Leaderboard, SlideResults } from '@/types/results'

function fail(error: { message: string } | null): asserts error is null {
  if (error) throw new Error(error.message)
}

export interface OpenEvent { id: string; pin: string; status: EventStatus }

/** The presentation's event that is not ended yet, or null. */
export async function getOpenEvent(presentationId: string): Promise<OpenEvent | null> {
  const { data, error } = await supabase
    .from('events').select('id, pin, status')
    .eq('presentation_id', presentationId).neq('status', 'ended').maybeSingle()
  fail(error)
  return data as OpenEvent | null
}

export async function createEvent(presentationId: string): Promise<{ eventId: string; pin: string }> {
  const { data, error } = await supabase.rpc('create_event', { p_presentation_id: presentationId })
  fail(error)
  const row = (Array.isArray(data) ? data[0] : data) as { event_id: string; pin: string }
  return { eventId: row.event_id, pin: row.pin }
}

export async function setEventStatus(eventId: string, status: EventStatus): Promise<void> {
  const { error } = await supabase.rpc('set_event_status', { p_event_id: eventId, p_status: status })
  fail(error)
}

export interface EventDetail {
  id: string
  presentation_id: string
  pin: string
  status: EventStatus
  active_slide_id: string | null
  phase: import('@/types/events').SlidePhase
  phase_opened_at: string | null
}

export async function getEventDetail(eventId: string): Promise<EventDetail | null> {
  const { data, error } = await supabase
    .from('events').select('id, presentation_id, pin, status, active_slide_id, phase, phase_opened_at')
    .eq('id', eventId).maybeSingle()
  fail(error)
  return data as EventDetail | null
}

export async function setActiveSlide(eventId: string, slideId: string): Promise<void> {
  const { error } = await supabase.rpc('set_active_slide', { p_event_id: eventId, p_slide_id: slideId })
  fail(error)
}

export async function setPhase(eventId: string, phase: import('@/types/events').SlidePhase): Promise<void> {
  const { error } = await supabase.rpc('set_phase', { p_event_id: eventId, p_phase: phase })
  fail(error)
}

export async function getResults(eventId: string, slideId?: string): Promise<SlideResults> {
  const { data, error } = await supabase.rpc('get_results', { p_event_id: eventId, p_slide_id: slideId ?? null })
  fail(error)
  return data as SlideResults
}

export async function getLeaderboard(eventId: string, limit = 10): Promise<Leaderboard> {
  const { data, error } = await supabase.rpc('get_leaderboard', { p_event_id: eventId, p_limit: limit })
  fail(error)
  return data as Leaderboard
}

export async function moderateResponse(responseId: string, status: 'visible' | 'hidden' | 'removed'): Promise<void> {
  const { error } = await supabase.rpc('moderate_response', { p_response_id: responseId, p_status: status })
  fail(error)
}

export async function getEventSettings(eventId: string): Promise<EventSettings> {
  const { data, error } = await supabase.from('event_settings')
    .select('allow_names, profanity_filter, max_participants').eq('event_id', eventId).single()
  fail(error)
  return data as EventSettings
}

export async function updateEventSettings(eventId: string, patch: Partial<EventSettings>): Promise<void> {
  const { data, error } = await supabase.from('event_settings').update(patch).eq('event_id', eventId).select('event_id')
  fail(error)
  if (!data || data.length === 0) throw new Error('Could not update the settings for this event.')
}
