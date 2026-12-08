// Drives the running demo server with the real supabase-js client, the way the app does. Usage: node demo/smoke.mjs
import assert from 'node:assert/strict'
import { createClient } from '@supabase/supabase-js'

const URL_ = process.env.DEMO_URL ?? 'http://localhost:8787'
const mk = () => createClient(URL_, 'demo-anon-key', { auth: { persistSession: false, autoRefreshToken: false } })
let n = 0
const ok = (m) => console.log(`  ok  ${++n}. ${m}`)
const must = (r, what) => { if (r.error) throw new Error(`${what}: ${r.error.message} (${r.error.code})`); return r.data }

const pres = mk()
const si = await pres.auth.signInWithPassword({ email: 'demo@echo.test', password: 'DemoPass123' })
assert.ok(si.data.session, si.error?.message); ok('presenter signs in')
assert.equal((await mk().auth.signInWithPassword({ email: 'demo@echo.test', password: 'wrong' })).error?.message, 'Invalid login credentials'); ok('wrong password is refused')
const sign = await mk().auth.signUp({ email: 'new@echo.test', password: 'Another123' })
assert.ok(sign.data.session); ok('a new presenter can sign up and gets a session')

const list = must(await pres.from('presentations').select('id, title, description, updated_at, slides(count), events(id, pin, status, participants(count))').neq('events.status', 'ended').order('updated_at', { ascending: false }), 'list')
assert.equal(list.length, 1); assert.equal(list[0].slides[0].count, 11); assert.deepEqual(list[0].events, []); ok('dashboard query with embedded counts: 1 presentation, 11 slides')
const pid = list[0].id
const slides = must(await pres.from('slides').select('id, presentation_id, position, type, title, config, slide_secrets(answer)').eq('presentation_id', pid).order('position', { ascending: true }), 'slides')
assert.equal(slides.length, 11); assert.deepEqual(slides[3].slide_secrets?.answer ?? slides[3].slide_secrets?.[0]?.answer, { correct: 1 }); ok('slides load in order with the quiz answer embedded')
assert.equal(must(await pres.from('presentations').select('id, title, description').eq('id', pid).maybeSingle(), 'one').id, pid); ok('maybeSingle works')
const made = must(await pres.from('presentations').insert({ owner_id: si.data.user.id, title: 'Scratch', description: '' }).select('id').single(), 'insert')
must(await pres.from('presentations').update({ description: 'edited' }).eq('id', made.id), 'update')
assert.equal(must(await pres.from('presentations').select('description').eq('id', made.id).single(), 'read').description, 'edited'); ok('insert, update and read back a presentation')
must(await pres.from('presentations').delete().eq('id', made.id), 'delete')
assert.equal((await pres.from('presentations').select('id').eq('id', made.id)).data.length, 0); ok('delete a presentation')
assert.equal((await mk().from('presentations').select('id')).error?.code, '42501'); ok('anonymous cannot read presentations (row security / privileges)')

const ev = must(await pres.rpc('create_event', { p_presentation_id: pid }), 'create_event')[0]
assert.match(ev.pin, /^[1-9]\d{5}$/); ok(`event launched, PIN ${ev.pin}`)
const evId = ev.event_id

// realtime: a phone listens on the public state channel
const phone = mk(); let heard = 0
await new Promise((resolve, reject) => {
  const t = setTimeout(() => reject(new Error('realtime did not subscribe')), 8000)
  phone.channel(`event:${evId}:state`, { config: { private: false } }).on('broadcast', { event: 'state' }, () => { heard++ })
    .subscribe((s) => { if (s === 'SUBSCRIBED') { clearTimeout(t); resolve() } })
}); ok('a phone subscribes to the Realtime state channel')

const chk = must(await mk().rpc('check_pin', { p_pin: ev.pin }), 'check_pin'); assert.equal(chk.ok, true); ok('check_pin accepts the PIN')
assert.equal(must(await mk().rpc('check_pin', { p_pin: '100000' }), 'x').reason, 'not_found'); ok('wrong PIN is reported')
const join = async (name) => { const c = mk(); const r = must(await c.rpc('join_event', { p_pin: ev.pin, p_name: name }), 'join'); assert.equal(r.ok, true); return { c, token: r.token } }
const asha = await join('Asha'), ben = await join('Ben'); ok('two participants join')

must(await pres.rpc('set_event_status', { p_event_id: evId, p_status: 'live' }), 'live'); await new Promise((r) => setTimeout(r, 400))
assert.ok(heard >= 1); ok(`Realtime delivered the state broadcast to the phone (${heard} message(s))`)
const state0 = must(await asha.c.rpc('get_participant_state', { p_token: asha.token }), 'state')
assert.equal(state0.slide.type, 'heading'); ok('phone state shows the first slide')

const go = async (i) => must(await pres.rpc('set_active_slide', { p_event_id: evId, p_slide_id: slides[i].id }), 'go')
const sub = (p, i, payload) => p.c.rpc('submit_response', { p_token: p.token, p_slide_id: slides[i].id, p_payload: payload })
await go(1); must(await sub(asha, 1, { option: 0 }), 'vote'); must(await sub(ben, 1, { option: 0 }), 'vote')
assert.equal((await sub(asha, 1, { option: 1 })).error?.message, 'already_submitted'); ok('poll votes accepted, duplicate refused with its short code')
const r1 = must(await pres.rpc('get_results', { p_event_id: evId }), 'results'); assert.deepEqual(r1.data.counts, [2, 0, 0, 0]); ok('presenter reads live poll results')

await go(3)
must(await sub(asha, 3, { option: 1 }), 'quiz'); must(await sub(ben, 3, { option: 0 }), 'quiz')
let st = must(await asha.c.rpc('get_participant_state', { p_token: asha.token }), 'state'); assert.equal(st.result, undefined); ok('no quiz result on phones before Reveal')
must(await pres.rpc('set_phase', { p_event_id: evId, p_phase: 'revealed' }), 'reveal')
st = must(await asha.c.rpc('get_participant_state', { p_token: asha.token }), 'state')
assert.equal(st.result.correct, true); assert.ok(st.result.points > 900 && st.result.points <= 1000); assert.equal(st.result.rank, 1); ok(`Asha is correct, ${st.result.points} points, rank 1`)
const stB = must(await ben.c.rpc('get_participant_state', { p_token: ben.token }), 'state'); assert.equal(stB.result.correct, false); assert.equal(stB.result.points, 0); ok('Ben is wrong, 0 points')
const lb = must(await pres.rpc('get_leaderboard', { p_event_id: evId, p_limit: 8 }), 'lb'); assert.equal(lb.entries[0].name, 'Asha'); assert.equal(lb.entries.length, 2); ok('leaderboard lists Asha first')
assert.ok((await mk().rpc('get_leaderboard', { p_event_id: evId })).error); ok('anonymous cannot read the leaderboard')

const exp = must(await pres.rpc('export_responses', { p_event_id: evId }), 'export'); assert.equal(exp.length, 4); ok('responses export returns 4 rows')
const detail = must(await pres.from('events').select('id, presentation_id, pin, status, active_slide_id, phase, phase_opened_at').eq('id', evId).maybeSingle(), 'detail'); assert.equal(detail.status, 'live'); ok('presenter reads the event row')
const settings = must(await pres.from('event_settings').select('allow_names, profanity_filter, max_participants').eq('event_id', evId).single(), 'settings'); assert.equal(settings.max_participants, 200)
must(await pres.from('event_settings').update({ max_participants: 150 }).eq('event_id', evId).select('event_id'), 'settings update'); ok('event settings read and update')
const dash = must(await pres.from('presentations').select('id, slides(count), events(id, pin, status, participants(count))').neq('events.status', 'ended'), 'dash'); assert.equal(dash[0].events[0].participants[0].count, 2); ok('dashboard shows 2 participants for the live event')

must(await pres.rpc('set_event_status', { p_event_id: evId, p_status: 'ended' }), 'end')
const ended = must(await pres.from('events').select('id, presentation_id, pin, ended_at').eq('status', 'ended').order('ended_at', { ascending: false, nullsFirst: false }).limit(500), 'ended'); assert.equal(ended.length, 1); ok('ended event is listed for export')
// ---- uploaded slide backgrounds (storage) ----
const me = si.data.user.id
const png = new Blob([Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108020000009077053e0000000c4944415408d763f8cfc000000301010018dd8db00000000049454e44ae426082', 'hex')], { type: 'image/png' })
const bgPath = `${me}/${crypto.randomUUID()}.png`
must(await pres.storage.from('slide-backgrounds').upload(bgPath, png, { contentType: 'image/png', upsert: false }), 'upload')
const pub = pres.storage.from('slide-backgrounds').getPublicUrl(bgPath).data.publicUrl
const got = await fetch(pub)
assert.equal(got.status, 200); assert.equal(got.headers.get('content-type'), 'image/png'); assert.equal((await got.arrayBuffer()).byteLength, 69); ok('presenter uploads a background; anyone can read it at its public address')
assert.ok((await pres.storage.from('slide-backgrounds').upload(`${crypto.randomUUID()}/${crypto.randomUUID()}.png`, png, { contentType: 'image/png' })).error); ok('uploading into someone else\'s folder is refused')
assert.ok((await mk().storage.from('slide-backgrounds').upload(`${me}/${crypto.randomUUID()}.png`, png, { contentType: 'image/png' })).error); ok('a signed-out visitor cannot upload')
assert.ok((await pres.storage.from('slide-backgrounds').upload(`${me}/${crypto.randomUUID()}.gif`, new Blob([new Uint8Array(10)], { type: 'image/gif' }), { contentType: 'image/gif' })).error); ok('a GIF is refused by the bucket')
const bgDeck = must(await pres.from('presentations').insert({ owner_id: me, title: 'Backgrounds', description: '' }).select('id').single(), 'deck')
const bgSlide = must(await pres.rpc('add_slide', { p_presentation_id: bgDeck.id, p_type: 'heading', p_title: 'Hi', p_config: { subtitle: '', design: { background: 'navy' } }, p_position: null }), 'add')
must(await pres.rpc('save_slide', { p_slide_id: bgSlide, p_type: 'heading', p_title: 'Hi', p_config: { subtitle: '', design: { background: 'image', image_path: bgPath, dim: 35 } }, p_answer: null }), 'save')
const saved = must(await pres.from('slides').select('config').eq('id', bgSlide).single(), 'read')
assert.deepEqual(saved.config.design, { background: 'image', image_path: bgPath, dim: 35 }); ok('a slide saves the uploaded picture as its background')
assert.ok((await pres.rpc('save_slide', { p_slide_id: bgSlide, p_type: 'heading', p_title: 'Hi', p_config: { subtitle: '', design: { background: 'image', image_path: 'https://evil.example/x.png' } }, p_answer: null })).error); ok('an outside web address is refused as a background')
const deck = must(await pres.from('slides').select('config').eq('presentation_id', pid).order('position'), 'deck')
assert.equal(deck[0].config.design.background, 'shineon'); ok('the sample deck opens on the default Shine On background')
const last = deck[deck.length - 1].config.design
assert.equal(last.background, 'image')
assert.equal((await fetch(pres.storage.from('slide-backgrounds').getPublicUrl(last.image_path).data.publicUrl)).status, 200); ok('its closing slide shows an uploaded picture that loads')
const shine = must(await pres.rpc('add_slide', { p_presentation_id: bgDeck.id, p_type: 'poll', p_title: 'Q', p_config: { options: ['a', 'b'], description: '', image_url: '', design: { background: 'shineon', dim: 15 } }, p_position: null }), 'shineon slide')
assert.ok(shine); ok('the database accepts Shine On as a background')
console.log(`\nSMOKE OK (${n} checks)`)
process.exit(0)
