import { z } from 'zod'
import type { ParticipantSession } from '@/types/participant'

const KEY = 'echo.participant.v1'
const schema = z.object({
  eventId: z.string(), participantId: z.string(), token: z.string().min(20),
  name: z.string().nullable(), pin: z.string(), title: z.string(),
})

/** The secret token lives only in this browser. Storage can be unavailable (private mode), so never throw. */
export function loadSession(): ParticipantSession | null {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return null
    const parsed = schema.safeParse(JSON.parse(raw))
    return parsed.success ? parsed.data : null
  } catch { return null }
}

let memory: ParticipantSession | null = null   // fallback when localStorage is blocked

export function saveSession(s: ParticipantSession): void {
  memory = s
  try { localStorage.setItem(KEY, JSON.stringify(s)) } catch { /* keep the in-memory copy */ }
}

export function currentSession(): ParticipantSession | null { return loadSession() ?? memory }

export function clearSession(): void {
  memory = null
  try { localStorage.removeItem(KEY) } catch { /* ignore */ }
}
