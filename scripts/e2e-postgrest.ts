// End-to-end check of the participant path through a real PostgREST (the HTTP layer Supabase uses).
// Uses the app's own service code. Run via supabase/tests/e2e.sh, which sets everything up.
import assert from 'node:assert/strict'
import { createHmac } from 'node:crypto'

const BASE = process.env.VITE_SUPABASE_URL!
const env = (k: string) => { const v = process.env[k]; if (!v) throw new Error(`missing ${k}`); return v }
const realFetch = globalThis.fetch

// supabase-js talks to /rest/v1/...; a bare PostgREST serves the same routes at the root.
let failNetwork = false
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  if (failNetwork) throw new TypeError('Failed to fetch')
  return realFetch(String(input).replace('/rest/v1/', '/'), init)
}) as typeof fetch

const jwt = (claims: object) => {
  const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url')
  const head = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ ...claims, exp: Math.floor(Date.now() / 1000) + 3600 })}`
  return `${head}.${createHmac('sha256', env('E2E_JWT_SECRET')).update(head).digest('base64url')}`
}
const raw = (path: string, init: RequestInit & { token?: string; headers?: Record<string, string> } = {}) =>
  realFetch(`${BASE}${path}`, { ...init, headers: { 'content-type': 'application/json', ...(init.token ? { authorization: `Bearer ${init.token}` } : {}), ...init.headers } })

const svc = await import('../src/services/participantService')
const { ParticipantApiError } = svc
const codeOf = async (p: Promise<unknown>) => { try { await p; return 'NO ERROR' } catch (e) { return e instanceof ParticipantApiError ? e.code : `OTHER:${String(e)}` } }

const pin = env('E2E_PIN'), poll = env('E2E_POLL_SLIDE'), event = env('E2E_EVENT'), owner = env('E2E_OWNER')
const presenter = jwt({ role: 'authenticated', sub: owner })
let passed = 0
const ok = (name: string) => { passed++; console.log(`  ok  ${name}`) }

// --- joining ---
const check = await svc.checkPin(pin)
assert.deepEqual(check, { ok: true, allow_names: true }); ok('check_pin accepts the live PIN')
assert.deepEqual(await svc.checkPin('100000'), { ok: false, reason: 'not_found' }); ok('unknown PIN is reported, not thrown')
assert.deepEqual(await svc.checkPin('abc'), { ok: false, reason: 'invalid_pin' }); ok('malformed PIN')
const a = await svc.joinEvent(pin, '  Asha  Rao ')
assert.ok(a.ok && a.token.length === 48 && a.name === 'Asha Rao'); ok('join_event returns a 48-char token and a cleaned name')
const b = await svc.joinEvent(pin, '')
assert.ok(a.ok && b.ok)
const tokA = a.ok ? a.token : '', tokB = b.ok ? b.token : ''

// --- state and submissions ---
const st = await svc.getParticipantState(tokA)
assert.equal(st.event.status, 'live'); assert.equal(st.slide?.type, 'poll'); assert.equal(st.me.name, 'Asha Rao')
assert.ok(!/correct|answer|secret/i.test(JSON.stringify(st))); ok('state shows the live slide and leaks no answer fields')
assert.ok((await svc.submitResponse(tokA, poll, { option: 1 })).ok); ok('submit_response accepts a vote')
assert.equal(await codeOf(svc.submitResponse(tokA, poll, { option: 0 })), 'already_submitted'); ok('duplicate vote -> code "already_submitted" over real HTTP')
assert.equal(await codeOf(svc.submitResponse(tokB, poll, { option: 9 })), 'invalid_response'); ok('invalid option -> "invalid_response"')
assert.equal((await svc.getParticipantState(tokA)).mine?.count, 1); ok('state remembers the vote after a "reload"')
assert.equal(await codeOf(svc.getParticipantState('z'.repeat(48))), 'session_not_found'); ok('unknown token -> "session_not_found"')

// --- client error classification ---
failNetwork = true
assert.equal(await codeOf(svc.getParticipantState(tokA)), 'network'); failNetwork = false; ok('dropped connection -> "network"')
const direct = await raw('/responses', { headers: { apikey: 'x' } })
assert.equal(direct.status, 401); ok('anonymous cannot read tables directly (HTTP ' + direct.status + ')')
const anonCall = await raw('/rpc/set_phase', { method: 'POST', body: JSON.stringify({ p_event_id: event, p_phase: 'closed' }) })
assert.ok([401, 403].includes(anonCall.status), `anon set_phase -> ${anonCall.status}`); ok('anonymous cannot run presenter functions')

// --- presenter over HTTP with a real JWT ---
const mine = await (await raw('/presentations?select=id,title', { token: presenter })).json()
assert.ok(Array.isArray(mine) && mine.length >= 1); ok('presenter JWT reads their own presentations (auth.uid() from request.jwt.claims)')
const stranger = await (await raw('/presentations?select=id', { token: jwt({ role: 'authenticated', sub: '99999999-0000-0000-0000-000000000009' }) })).json()
assert.deepEqual(stranger, []); ok('a different presenter sees none of them')
const close = await raw('/rpc/set_phase', { method: 'POST', token: presenter, body: JSON.stringify({ p_event_id: event, p_phase: 'closed' }) })
assert.equal(close.status, 204); ok('presenter closes submissions')
assert.equal(await codeOf(svc.submitResponse(tokB, poll, { option: 0 })), 'slide_closed'); ok('closed -> "slide_closed" for participants')
const resp = await (await raw('/responses?select=payload&order=created_at', { token: presenter })).json()
assert.equal(resp.length, 1); ok('presenter can read the stored response')
await raw('/rpc/set_phase', { method: 'POST', token: presenter, body: JSON.stringify({ p_event_id: event, p_phase: 'open' }) })
assert.ok((await svc.submitResponse(tokB, poll, { option: 0 })).ok); ok('reopened -> accepted again')

// --- results and moderation over HTTP (Phase 4) ---
const getResults = (token?: string) => raw('/rpc/get_results', { method: 'POST', token, body: JSON.stringify({ p_event_id: event }) })
const results = await (await getResults(presenter)).json()
assert.equal(results.type, 'poll'); assert.deepEqual(results.data.counts, [1, 1]); assert.equal(results.responses, 2)
assert.equal(results.joined, 2); ok('presenter reads aggregated results (counts, totals, joined) through PostgREST')
assert.ok([401, 403].includes((await getResults()).status)); ok('anonymous cannot read results')
const other = jwt({ role: 'authenticated', sub: '99999999-0000-0000-0000-000000000009' })
const denied = await getResults(other)
assert.equal(denied.status, 403); assert.equal((await denied.json()).message, 'event not found'); ok('another presenter is refused: "event not found" (HTTP 403)')
const voteRow = (await (await raw('/responses?select=id&limit=1', { token: presenter })).json())[0]
const mod = await raw('/rpc/moderate_response', { method: 'POST', token: presenter, body: JSON.stringify({ p_response_id: voteRow.id, p_status: 'removed' }) })
assert.equal(mod.status, 400); assert.match((await mod.json()).message, /Only words, answers and questions/); ok('poll votes cannot be moderated; the message reaches the client')
const settings = await raw(`/event_settings?event_id=eq.${event}&select=allow_names,profanity_filter,max_participants`, { token: presenter })
assert.equal((await settings.json()).length, 1); ok('presenter reads their event settings; the row is filtered by RLS for others')
assert.deepEqual(await (await raw(`/event_settings?event_id=eq.${event}&select=allow_names`, { token: other })).json(), [])

// --- quiz scoring, reveal gating, leaderboard and exports over HTTP (Phase 5) ---
const quiz = env('E2E_QUIZ_SLIDE')
const rpc = (fn: string, args: object, token?: string) => raw(`/rpc/${fn}`, { method: 'POST', token, body: JSON.stringify(args) })
assert.equal((await rpc('set_active_slide', { p_event_id: event, p_slide_id: quiz }, presenter)).status, 204); ok('presenter moves to the quiz slide')
assert.ok((await svc.submitResponse(tokA, quiz, { option: 1 })).ok)       // correct
assert.ok((await svc.submitResponse(tokB, quiz, { option: 0 })).ok)       // wrong
const openState = await svc.getParticipantState(tokA)
assert.equal((openState as unknown as Record<string, unknown>).result, undefined)
assert.ok(!/correct_option/.test(JSON.stringify(openState))); ok('no result or answer reaches a phone while the quiz is open')
assert.deepEqual((await (await rpc('get_leaderboard', { p_event_id: event }, presenter)).json()).entries, []); ok('leaderboard stays empty until the answer is revealed')
assert.equal((await rpc('set_phase', { p_event_id: event, p_phase: 'revealed' }, presenter)).status, 204)
const resA = (await svc.getParticipantState(tokA)) as unknown as { result: { correct: boolean; points: number; correct_option: number; rank: number } }
const resB = (await svc.getParticipantState(tokB)) as unknown as { result: { correct: boolean; points: number; rank: number } }
assert.equal(resA.result.correct, true); assert.equal(resA.result.correct_option, 1)
assert.ok(resA.result.points > 900 && resA.result.points <= 1000, `speed bonus points ${resA.result.points}`)
assert.equal(resB.result.correct, false); assert.equal(resB.result.points, 0)
assert.equal(resA.result.rank, 1); assert.equal(resB.result.rank, 2); ok('after reveal each phone gets its own correctness, points and rank')
const board = await (await rpc('get_leaderboard', { p_event_id: event }, presenter)).json()
assert.equal(board.entries.length, 2); assert.equal(board.entries[0].name, 'Asha Rao'); assert.equal(board.entries[0].rank, 1); ok('presenter reads the leaderboard')
assert.ok([401, 403].includes((await rpc('get_leaderboard', { p_event_id: event })).status)); ok('anonymous cannot read the leaderboard')
const lbOther = await rpc('get_leaderboard', { p_event_id: event }, other)
assert.equal(lbOther.status, 403); assert.equal((await lbOther.json()).message, 'event not found'); ok('another presenter is refused the leaderboard')
const exp = await (await rpc('export_responses', { p_event_id: event }, presenter)).json()
assert.equal(exp.length, 4); assert.ok(exp.some((r: { slide_type: string; answer: string; participant: string }) => r.slide_type === 'quiz' && r.answer === 'x' && r.participant === 'Asha Rao')); ok('presenter exports responses with readable answers')
assert.equal((await (await rpc('export_quiz_scores', { p_event_id: event }, presenter)).json()).length, 2); ok('presenter exports quiz scores')
assert.equal((await rpc('export_responses', { p_event_id: event }, other)).status, 403); ok('another presenter cannot export')
assert.ok([401, 403].includes((await rpc('export_responses', { p_event_id: event })).status)); ok('anonymous cannot export')

// --- PIN guessing: per-client limit keyed on the forwarded address (a PostgREST request header) ---
const guess = (ip: string, p = '999999') => raw('/rpc/check_pin', { method: 'POST', headers: { 'x-forwarded-for': ip }, body: JSON.stringify({ p_pin: p }) }).then((r) => r.json())
for (let i = 0; i < 30; i++) assert.equal((await guess('203.0.113.7')).reason, 'not_found')
assert.equal((await guess('203.0.113.7')).reason, 'too_many_attempts')
assert.equal((await guess('203.0.113.7', pin)).reason, 'too_many_attempts')
assert.equal((await guess('203.0.113.8', pin)).ok, true); ok('PIN guessing is blocked per client address; others unaffected')

console.log(`\nE2E OK (${passed} checks)`)
