import { supabase } from '@/lib/supabase'
import type { ParticipantSession, ParticipantState } from '@/types/participant'

/** `code` is the database's error code (for example "slide_closed") or "network". */
export class ParticipantApiError extends Error {
  constructor(public code: string, message?: string) { super(message ?? code) }
}

async function rpc<T>(fn: string, args: Record<string, unknown>): Promise<T> {
  let result
  try { result = await supabase.rpc(fn, args) } catch { throw new ParticipantApiError('network') }
  const { data, error } = result
  if (error) {
    // Our functions raise short snake_case codes with an SQLSTATE; anything else is not ours.
    const ours = Boolean(error.code) && /^[a-z_]+$/.test(error.message)
    throw new ParticipantApiError(ours ? error.message : error.code ? 'unexpected' : 'network', error.message)
  }
  return data as T
}

export type PinCheck = { ok: true; allow_names: boolean } | { ok: false; reason: string }
export type JoinResult = ({ ok: true; token: string; event_id: string; participant_id: string; name: string | null; title: string }) | { ok: false; reason: string }

export const checkPin = (pin: string) => rpc<PinCheck>('check_pin', { p_pin: pin })

export const joinEvent = (pin: string, name: string) => rpc<JoinResult>('join_event', { p_pin: pin, p_name: name || null })

export const sessionFromJoin = (r: Extract<JoinResult, { ok: true }>, pin: string): ParticipantSession => ({
  eventId: r.event_id, participantId: r.participant_id, token: r.token, name: r.name, pin, title: r.title,
})

export const getParticipantState = (token: string) => rpc<ParticipantState>('get_participant_state', { p_token: token })

export const submitResponse = (token: string, slideId: string, payload: Record<string, unknown>) =>
  rpc<{ ok: true; response_id: string }>('submit_response', { p_token: token, p_slide_id: slideId, p_payload: payload })

export const voteQuestion = (token: string, responseId: string) =>
  rpc<{ upvotes: number }>('vote_question', { p_token: token, p_response_id: responseId })
