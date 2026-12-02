import { createClient } from '@supabase/supabase-js'

const rawUrl = (import.meta.env.VITE_SUPABASE_URL as string | undefined) || undefined
const key = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined) || undefined
// The local demo (demo/) serves the app and its API from one address; "same-origin" means "wherever this page came from",
// so phones on the same network reach it without any extra setup. A real project always uses its own https URL.
const url = rawUrl === 'same-origin' ? window.location.origin : rawUrl

/** True when both public env vars are present. The app shows a setup notice otherwise. */
export const isSupabaseConfigured = Boolean(url && key)

// Only the public (publishable/anon) key is ever used in the browser.
export const supabase = createClient(
  url ?? 'http://localhost:54321',
  key ?? 'missing-key',
  {
    auth: { persistSession: true, autoRefreshToken: true },
    realtime: { params: { eventsPerSecond: 10 } },
  },
)
