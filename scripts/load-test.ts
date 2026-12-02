// Load test for a LIVE Supabase project. It creates real participants and real responses.
//
// Run it only against a throwaway event on your own project (never a real session), then end or delete the event.
// It must be run by the owner: it needs the project URL, the public key and a live event's PIN.
//
//   $env:VITE_SUPABASE_URL = "https://xxxx.supabase.co"
//   $env:VITE_SUPABASE_ANON_KEY = "sb_publishable_..."
//   $env:LOAD_PIN = "123456"                       # a live event with a poll slide active
//   # optional, lets the script move slides and measure the broadcast fan-out:
//   $env:LOAD_EVENT_ID = "<event uuid>"; $env:LOAD_EMAIL = "you@example.com"; $env:LOAD_PASSWORD = "..."
//   node scripts/load-test.ts --participants 50 --confirm      (Node 22.18 or newer runs TypeScript directly)
//
// What it measures (from ONE machine, so network latency is that machine's, not a room full of phones):
//   join latency and failures, how many clients get a Realtime connection, how many receive the slide-change
//   broadcast and how long it takes, and the latency and failures of a simultaneous vote from everyone.
// Results are printed and written to load-test-result-<time>.json. Nothing here proves behaviour on real phones.
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { writeFileSync } from 'node:fs'

const argv = process.argv.slice(2)
const flag = (name: string) => argv.includes(`--${name}`)
const num = (name: string, fallback: number) => {
  const i = argv.indexOf(`--${name}`)
  const v = i >= 0 ? Number(argv[i + 1]) : NaN
  return Number.isFinite(v) && v > 0 ? v : fallback
}
const need = (k: string) => { const v = process.env[k]; if (!v) { console.error(`Missing environment variable ${k}. See the comment at the top of this file.`); process.exit(2) } return v }

const N = Math.min(num('participants', 50), 200)
const BATCH = num('batch', 25)                 // joins started per second
const WAIT_MS = num('wait', 10) * 1000         // how long to wait for broadcasts after a slide change

if (!flag('confirm')) {
  console.error(`This will join ${N} fake participants to the live event and submit votes. It uses real project quota.\nRe-run with --confirm to proceed.`)
  process.exit(1)
}

const url = need('VITE_SUPABASE_URL'), key = need('VITE_SUPABASE_ANON_KEY'), pin = need('LOAD_PIN')
const eventId = process.env.LOAD_EVENT_ID, email = process.env.LOAD_EMAIL, password = process.env.LOAD_PASSWORD

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
const pct = (xs: number[], p: number) => { if (!xs.length) return null; const s = [...xs].sort((a, b) => a - b); return Math.round(s[Math.min(s.length - 1, Math.floor((p / 100) * s.length))]) }
const stats = (xs: number[]) => ({ n: xs.length, p50: pct(xs, 50), p95: pct(xs, 95), max: xs.length ? Math.round(Math.max(...xs)) : null })
const tally = (xs: string[]) => xs.reduce<Record<string, number>>((m, x) => { m[x] = (m[x] ?? 0) + 1; return m }, {})

interface Client { id: number; sb: SupabaseClient; token?: string; subscribed: boolean; gotState?: number }
const clients: Client[] = Array.from({ length: N }, (_, id) => ({
  id, subscribed: false,
  sb: createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false }, realtime: { params: { eventsPerSecond: 10 } } }),
}))

const result: Record<string, unknown> = { startedAt: new Date().toISOString(), participants: N, note: 'Measured from one machine. See docs/TEST_REPORT.md for how to read this.' }

// ---- 1. join, ramped so the test does not itself trip the rate limits ----
const joinMs: number[] = [], joinFail: string[] = []
let realEventId = eventId
for (let i = 0; i < N; i += BATCH) {
  await Promise.all(clients.slice(i, i + BATCH).map(async (c) => {
    const t0 = performance.now()
    const { data, error } = await c.sb.rpc('join_event', { p_pin: pin, p_name: `load-${c.id}` })
    joinMs.push(performance.now() - t0)
    if (error) { joinFail.push(`error:${error.message}`); return }
    const r = data as { ok: boolean; token?: string; reason?: string; event_id?: string }
    if (!r.ok) { joinFail.push(r.reason ?? 'unknown'); return }
    c.token = r.token; realEventId ??= r.event_id
  }))
  await sleep(1000)
}
result.join = { ok: clients.filter((c) => c.token).length, latencyMs: stats(joinMs), failures: tally(joinFail) }
console.log('join', result.join)

// ---- 2. open a Realtime connection per participant and listen for slide changes ----
let t0Change = 0
const stateLatency: number[] = []
await Promise.all(clients.filter((c) => c.token).map((c) => new Promise<void>((resolve) => {
  const timer = setTimeout(resolve, 15_000)
  c.sb.channel(`event:${realEventId}:state`, { config: { private: false } })
    .on('broadcast', { event: 'state' }, () => { if (t0Change) { c.gotState = performance.now() - t0Change; stateLatency.push(c.gotState) } })
    .subscribe((status) => { if (status === 'SUBSCRIBED') { c.subscribed = true; clearTimeout(timer); resolve() } })
})))
result.realtime = { subscribed: clients.filter((c) => c.subscribed).length, of: clients.filter((c) => c.token).length }
console.log('realtime', result.realtime)

// ---- 3. presenter changes slide; measure how many phones hear about it, and how fast ----
if (eventId && email && password) {
  const presenter = createClient(url, key, { auth: { persistSession: false } })
  const { error: authError } = await presenter.auth.signInWithPassword({ email, password })
  if (authError) { console.error('presenter sign-in failed:', authError.message); result.slideChange = { skipped: authError.message } }
  else {
    const { data: ev } = await presenter.from('events').select('presentation_id, active_slide_id').eq('id', eventId).single()
    const { data: slides } = await presenter.from('slides').select('id').eq('presentation_id', ev!.presentation_id).order('position')
    const ids = (slides ?? []).map((s: { id: string }) => s.id)
    const next = ids[(ids.indexOf(ev!.active_slide_id) + 1) % ids.length]
    t0Change = performance.now()
    const { error } = await presenter.rpc('set_active_slide', { p_event_id: eventId, p_slide_id: next })
    if (error) result.slideChange = { error: error.message }
    else {
      await sleep(WAIT_MS)
      result.slideChange = { received: stateLatency.length, of: result.realtime && (result.realtime as { subscribed: number }).subscribed, latencyMs: stats(stateLatency), waitedMs: WAIT_MS }
    }
  }
  console.log('slideChange', result.slideChange)
} else {
  result.slideChange = { skipped: 'LOAD_EVENT_ID, LOAD_EMAIL and LOAD_PASSWORD not set' }
  console.log('slideChange skipped (no presenter credentials)')
}

// ---- 4. everyone reads their state and votes at the same moment ----
const stateMs: number[] = [], voteMs: number[] = [], voteFail: string[] = []
await Promise.all(clients.filter((c) => c.token).map(async (c) => {
  let s0 = performance.now()
  const { data, error } = await c.sb.rpc('get_participant_state', { p_token: c.token })
  stateMs.push(performance.now() - s0)
  if (error) { voteFail.push(`state:${error.message}`); return }
  const slide = (data as { slide: { id: string; type: string } | null }).slide
  if (!slide || slide.type !== 'poll') { voteFail.push(`slide_not_poll:${slide?.type ?? 'none'}`); return }
  s0 = performance.now()
  const { error: e2 } = await c.sb.rpc('submit_response', { p_token: c.token, p_slide_id: slide.id, p_payload: { option: c.id % 2 } })
  voteMs.push(performance.now() - s0)
  if (e2) voteFail.push(e2.message)
}))
result.state = { latencyMs: stats(stateMs) }
result.vote = { ok: voteMs.length - voteFail.filter((f) => !f.startsWith('state:') && !f.startsWith('slide_not_poll')).length, latencyMs: stats(voteMs), failures: tally(voteFail) }
console.log('state', result.state); console.log('vote', result.vote)

// ---- 5. clean up connections and write the result ----
await Promise.all(clients.map((c) => c.sb.removeAllChannels()))
result.finishedAt = new Date().toISOString()
const file = `load-test-result-${Date.now()}.json`
writeFileSync(file, JSON.stringify(result, null, 2))
console.log(`\nWrote ${file}. Now end or delete the test event in the dashboard.`)
process.exit(0)
