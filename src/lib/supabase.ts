import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined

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
