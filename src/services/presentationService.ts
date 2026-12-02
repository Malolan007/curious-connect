import { supabase } from '@/lib/supabase'
import type { EventStatus } from '@/types/events'

export interface PresentationSummary {
  id: string
  title: string
  description: string
  updated_at: string
  slideCount: number
  /** The event that is not yet ended, if any (at most one per presentation). */
  event: { id: string; pin: string; status: EventStatus; participants: number } | null
  /** The most recent event that has ended, so its data can still be exported. */
  lastEnded: { id: string; pin: string; ended_at: string | null } | null
}

export interface PresentationMeta { id: string; title: string; description: string }

function fail(error: { message: string } | null): asserts error is null {
  if (error) throw new Error(error.message)
}

export async function listPresentations(): Promise<PresentationSummary[]> {
  const { data, error } = await supabase
    .from('presentations')
    .select('id, title, description, updated_at, slides(count), events(id, pin, status, participants(count))')
    .neq('events.status', 'ended')
    .order('updated_at', { ascending: false })
  fail(error)

  // Newest ended event per presentation (the list above is ordered newest first, so the first one seen wins).
  const { data: ended, error: endedError } = await supabase
    .from('events').select('id, presentation_id, pin, ended_at')
    .eq('status', 'ended').order('ended_at', { ascending: false, nullsFirst: false }).limit(500)
  fail(endedError)
  const lastEnded = new Map<string, NonNullable<PresentationSummary['lastEnded']>>()
  for (const e of (ended ?? []) as Array<{ id: string; presentation_id: string; pin: string; ended_at: string | null }>) {
    if (!lastEnded.has(e.presentation_id)) lastEnded.set(e.presentation_id, { id: e.id, pin: e.pin, ended_at: e.ended_at })
  }

  return (data ?? []).map((row: any) => {
    const ev = (row.events ?? [])[0]
    return {
      id: row.id, title: row.title, description: row.description, updated_at: row.updated_at,
      slideCount: row.slides?.[0]?.count ?? 0,
      event: ev ? { id: ev.id, pin: ev.pin, status: ev.status, participants: ev.participants?.[0]?.count ?? 0 } : null,
      lastEnded: lastEnded.get(row.id) ?? null,
    }
  })
}

export async function getPresentation(id: string): Promise<PresentationMeta | null> {
  const { data, error } = await supabase.from('presentations').select('id, title, description').eq('id', id).maybeSingle()
  fail(error)
  return data as PresentationMeta | null
}

export async function createPresentation(input: { title: string; description: string }): Promise<string> {
  const { data: auth } = await supabase.auth.getUser()
  if (!auth.user) throw new Error('You are signed out. Sign in again.')
  const { data, error } = await supabase
    .from('presentations')
    .insert({ owner_id: auth.user.id, title: input.title.trim(), description: input.description.trim() })
    .select('id').single()
  fail(error)
  return data.id as string
}

export async function updatePresentationMeta(id: string, patch: { title?: string; description?: string }): Promise<void> {
  const { error } = await supabase.from('presentations').update(patch).eq('id', id)
  fail(error)
}

export async function deletePresentation(id: string): Promise<void> {
  const { error } = await supabase.from('presentations').delete().eq('id', id)
  fail(error)
}

export async function duplicatePresentation(id: string): Promise<string> {
  const { data, error } = await supabase.rpc('duplicate_presentation', { p_presentation_id: id })
  fail(error)
  return data as string
}
