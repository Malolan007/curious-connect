// ECHO local demo server.
//   * the real migrations running in an in-memory Postgres (PGlite, inside this process; no other database is touched)
//   * a small PostgREST-style API (/rest/v1) covering what the app uses, with the real roles and row-level security
//   * a stand-in for Supabase sign-in (/auth/v1): email + password, JWTs signed with a random per-run secret
//   * a stand-in for Supabase Realtime (/realtime/v1/websocket): broadcasts what the database triggers send
//   * the built app (demo/dist)
// Demo only. Not secure, not for the internet. Everything is lost when you stop it.
import http from 'node:http'
import os from 'node:os'
import { createHmac, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto'
import { readFile, stat } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { extname, join, normalize, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { WebSocketServer } from 'ws'
import { crc32, deflateSync } from 'node:zlib'
import { freshDb } from './db.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const DIST = join(here, 'dist')
const PORT = Number(process.env.PORT ?? 8787)
const SECRET = randomBytes(32)
const DEMO_USER = { email: 'demo@echo.test', password: 'DemoPass123' }

console.log('Starting in-memory database and applying migrations...')
const db = await freshDb()

// ---------------------------------------------------------------- JWT and users
const b64 = (o) => Buffer.from(typeof o === 'string' ? o : JSON.stringify(o)).toString('base64url')
const sign = (claims, ttl = 3600) => {
  const head = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ ...claims, iat: Math.floor(Date.now() / 1000), exp: Math.floor(Date.now() / 1000) + ttl })}`
  return `${head}.${createHmac('sha256', SECRET).update(head).digest('base64url')}`
}
function verify(token) {
  const [h, p, s] = String(token).split('.')
  if (!h || !p || !s) return null
  const good = createHmac('sha256', SECRET).update(`${h}.${p}`).digest()
  const given = Buffer.from(s, 'base64url')
  if (good.length !== given.length || !timingSafeEqual(good, given)) return null
  try { const c = JSON.parse(Buffer.from(p, 'base64url').toString()); return c.exp > Date.now() / 1000 ? c : null } catch { return null }
}

const users = new Map()          // email -> { id, email, password, created }
const refreshTokens = new Map()  // token -> user id
const userJson = (u) => ({
  id: u.id, aud: 'authenticated', role: 'authenticated', email: u.email, email_confirmed_at: u.created, phone: '',
  confirmed_at: u.created, last_sign_in_at: new Date().toISOString(), app_metadata: { provider: 'email', providers: ['email'] },
  user_metadata: {}, identities: [], created_at: u.created, updated_at: u.created,
})
function session(u) {
  const refresh = randomBytes(18).toString('base64url')
  refreshTokens.set(refresh, u.id)
  return {
    access_token: sign({ sub: u.id, role: 'authenticated', aud: 'authenticated', email: u.email }),
    token_type: 'bearer', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600,
    refresh_token: refresh, user: userJson(u),
  }
}
async function createUser(email, password) {
  const u = { id: randomUUID(), email, password, created: new Date().toISOString() }
  await db.query('insert into auth.users (id, email) values ($1, $2)', [u.id, email])   // trigger creates the profile
  users.set(email, u)
  return u
}

// ---------------------------------------------------------------- running SQL as a Supabase role
const ident = /^[A-Za-z_][A-Za-z0-9_]*$/
const q = (name) => { if (!ident.test(name)) throw httpError(400, 'PGRST100', `invalid name ${name}`); return `"${name}"` }
function httpError(status, code, message, details = null) { return Object.assign(new Error(message), { status, pgrst: { code, message, details, hint: null } }) }

function pgError(e) {
  if (e.pgrst) return { status: e.status, body: e.pgrst }
  const code = e.code ?? 'XX000'
  let status = 400
  if (code === '42501') status = 403
  else if (code === 'P0002' || code === '42883') status = 404
  else if (code.startsWith('23')) status = 409
  return { status, body: { code, message: e.message, details: e.detail ?? null, hint: e.hint ?? null } }
}

/** Runs fn in a transaction as anon/authenticated with the request's JWT claims, as PostgREST does. */
function asRole(auth, ip, fn) {
  const role = auth ? 'authenticated' : 'anon'
  return db.transaction(async (tx) => {
    await tx.query(`set local role ${role}`)
    await tx.query(`select set_config('request.jwt.claims', $1, true), set_config('request.jwt.claim.sub', $2, true), set_config('request.headers', $3, true)`,
      [JSON.stringify(auth ?? { role: 'anon' }), auth?.sub ?? '', JSON.stringify({ 'x-forwarded-for': ip })])
    return fn(tx)
  })
}

// ---------------------------------------------------------------- schema reflection (for embedded selects)
const tables = new Set((await db.query(`select tablename from pg_tables where schemaname = 'public'`)).rows.map((r) => r.tablename))
const fks = (await db.query(`
  select (select relname from pg_class where oid = c.conrelid) as child, (select relname from pg_class where oid = c.confrelid) as parent,
         (select attname from pg_attribute where attrelid = c.conrelid and attnum = c.conkey[1]) as child_col,
         (select attname from pg_attribute where attrelid = c.confrelid and attnum = c.confkey[1]) as parent_col,
         exists (select 1 from pg_constraint u where u.conrelid = c.conrelid and u.contype in ('p','u') and u.conkey = c.conkey) as child_unique
    from pg_constraint c where c.contype = 'f' and c.connamespace = 'public'::regnamespace`)).rows
const fnCache = new Map()
async function fnInfo(name) {
  if (fnCache.has(name)) return fnCache.get(name)
  const r = (await db.query(`
    select p.proargnames[1:p.pronargs] as names,
           array(select format_type(t, null) from unnest(string_to_array(p.proargtypes::text, ' ')::oid[]) with ordinality u(t, o) order by o) as types,
           p.proretset as is_set, p.prorettype = 'void'::regtype as is_void
      from pg_proc p where p.proname = $1 and p.pronamespace = 'public'::regnamespace`, [name])).rows[0] ?? null
  fnCache.set(name, r)
  return r
}

// ---------------------------------------------------------------- RPC
const arrayLiteral = (a) => `{${a.map((x) => `"${String(x).replace(/(["\\])/g, '\\$1')}"`).join(',')}}`
function toParam(value, type) {
  if (value === null || value === undefined) return null
  if (type.endsWith('[]')) return Array.isArray(value) ? arrayLiteral(value) : String(value)
  if (type === 'jsonb' || type === 'json') return JSON.stringify(value)
  return typeof value === 'object' ? JSON.stringify(value) : String(value)
}
async function rpc(fn, body, auth, ip) {
  if (!ident.test(fn)) throw httpError(404, 'PGRST202', 'function not found')
  const info = await fnInfo(fn)
  if (!info) throw httpError(404, 'PGRST202', `Could not find the function public.${fn} in the schema cache`)
  const args = body && typeof body === 'object' && !Array.isArray(body) ? body : {}
  const keys = Object.keys(args)
  for (const k of keys) if (!info.names?.includes(k)) throw httpError(404, 'PGRST202', `Could not find the function public.${fn}(${keys.join(', ')}) in the schema cache`)
  const params = keys.map((k) => toParam(args[k], info.types[info.names.indexOf(k)]))
  const call = `public.${q(fn)}(${keys.map((k, i) => `${q(k)} => $${i + 1}::${info.types[info.names.indexOf(k)]}`).join(', ')})`
  return asRole(auth, ip, async (tx) => {
    const sql = info.is_set ? `select * from ${call}` : `select ${call} as r`
    const res = await tx.query(sql, params)
    if (info.is_void) return { status: 204 }
    return { status: 200, body: info.is_set ? res.rows : res.rows[0]?.r ?? null }
  })
}

// ---------------------------------------------------------------- table API (select / insert / update / delete)
function parseSelect(s) {
  let i = 0
  function list() {
    const items = []
    while (i < s.length) {
      while (s[i] === ' ') i++
      if (s[i] === ')') break
      let name = ''
      while (i < s.length && !',()'.includes(s[i])) name += s[i++]
      name = name.trim()
      if (s[i] === '(') { i++; const children = list(); i++; items.push({ name, children }) } else if (name) items.push({ name })
      while (s[i] === ' ') i++
      if (s[i] === ',') i++
    }
    return items
  }
  return list()
}
const OPS = { eq: '=', neq: '<>', gt: '>', gte: '>=', lt: '<', lte: '<=' }
function parseFilters(url) {
  const root = [], embedded = {}
  for (const [key, raw] of url.searchParams) {
    if (['select', 'order', 'limit', 'offset', 'columns', 'on_conflict'].includes(key)) continue
    const m = /^([^.]+)\.(.+)$/.exec(raw)
    if (!m) continue
    const [, op, val] = m
    const parts = key.split('.')
    const f = { col: parts[parts.length - 1], op, val }
    if (parts.length > 1) (embedded[parts[0]] ??= []).push(f); else root.push(f)
  }
  return { root, embedded }
}
function where(filters, alias, params) {
  return filters.map((f) => {
    const col = `${alias}.${q(f.col)}`
    if (f.op === 'is') return `${col} is ${f.val === 'null' ? 'null' : f.val === 'true' ? 'true' : f.val === 'false' ? 'false' : 'null'}`
    if (f.op === 'in') { params.push(`{${f.val.replace(/^\(|\)$/g, '')}}`); return `${col} = any($${params.length})` }
    if (!OPS[f.op]) throw httpError(400, 'PGRST100', `unsupported operator ${f.op}`)
    params.push(f.val); return `${col} ${OPS[f.op]} $${params.length}`
  })
}
let aliasN = 0
const key = (name) => { q(name); return `'${name}'` }   // JSON object key as a string literal (name already validated)
function objectSql(table, alias, nodes, embedded, params) {
  if (nodes.length === 0 || (nodes.length === 1 && nodes[0].name === '*')) return `to_jsonb(${alias})`
  const parts = nodes.map((n) => {
    if (!n.children) return `${key(n.name)}, ${alias}.${q(n.name)}`
    if (!tables.has(n.name)) throw httpError(400, 'PGRST200', `Could not find a relationship between '${table}' and '${n.name}'`)
    const many = fks.find((f) => f.child === n.name && f.parent === table)
    const one = fks.find((f) => f.child === table && f.parent === n.name)
    const rel = many ?? one
    if (!rel) throw httpError(400, 'PGRST200', `Could not find a relationship between '${table}' and '${n.name}'`)
    const c = `t${++aliasN}`
    const cond = many ? `${c}.${q(many.child_col)} = ${alias}.${q(many.parent_col)}` : `${c}.${q(one.parent_col)} = ${alias}.${q(one.child_col)}`
    const extra = where(embedded[n.name] ?? [], c, params)
    const w = [cond, ...extra].join(' and ')
    const isCount = n.children.length === 1 && n.children[0].name === 'count' && !n.children[0].children
    if (isCount) return `${key(n.name)}, (select jsonb_build_array(jsonb_build_object('count', count(*))) from public.${q(n.name)} ${c} where ${w})`
    const inner = objectSql(n.name, c, n.children, {}, params)
    if (many && !many.child_unique) return `${key(n.name)}, (select coalesce(jsonb_agg(${inner}), '[]'::jsonb) from public.${q(n.name)} ${c} where ${w})`
    return `${key(n.name)}, (select ${inner} from public.${q(n.name)} ${c} where ${w} limit 1)`
  })
  return `jsonb_build_object(${parts.join(', ')})`
}
function selectSql(table, source, url, params) {
  const nodes = parseSelect(url.searchParams.get('select') ?? '*')
  const { root, embedded } = parseFilters(url)
  const clauses = where(root, 'r', params)
  const order = (url.searchParams.get('order') ?? '').split(',').filter(Boolean).map((o) => {
    const [col, ...mods] = o.split('.')
    return `r.${q(col)} ${mods.includes('desc') ? 'desc' : 'asc'}${mods.includes('nullslast') ? ' nulls last' : mods.includes('nullsfirst') ? ' nulls first' : ''}`
  })
  const limit = Number(url.searchParams.get('limit'))
  return `select ${objectSql(table, 'r', nodes, embedded, params)} as j from ${source} r${clauses.length ? ` where ${clauses.join(' and ')}` : ''}${order.length ? ` order by ${order.join(', ')}` : ''}${Number.isInteger(limit) && limit > 0 ? ` limit ${limit}` : ''}`
}
function selectOnly(url) { const u = new URL('http://x/'); u.searchParams.set('select', url.searchParams.get('select') ?? '*'); return u }
async function tableRequest(method, table, url, body, headers, auth, ip) {
  if (!tables.has(table)) throw httpError(404, 'PGRST205', `Could not find the table 'public.${table}' in the schema cache`)
  const wantRows = /return=representation/.test(headers.prefer ?? '')
  const single = /vnd\.pgrst\.object\+json/.test(headers.accept ?? '')
  const params = []
  let sql
  if (method === 'GET') sql = selectSql(table, `public.${q(table)}`, url, params)
  else {
    const rows = Array.isArray(body) ? body : [body]
    const cols = [...new Set(rows.flatMap((r) => Object.keys(r ?? {})))]
    if (method === 'POST') {
      if (!cols.length) throw httpError(400, 'PGRST102', 'Empty or invalid json')
      params.push(JSON.stringify(rows))
      const ins = `insert into public.${q(table)} (${cols.map(q).join(', ')}) select ${cols.map(q).join(', ')} from jsonb_populate_recordset(null::public.${q(table)}, $1::jsonb) returning *`
      sql = wantRows ? `with m as (${ins}) ${selectSql(table, 'm', url, params)}` : ins
    } else if (method === 'PATCH') {
      if (!cols.length) throw httpError(400, 'PGRST102', 'Empty or invalid json')
      params.push(JSON.stringify(body))
      const w = where(parseFilters(url).root, 'u', params)
      const upd = `update public.${q(table)} u set (${cols.map(q).join(', ')}) = (select ${cols.map(q).join(', ')} from jsonb_populate_record(null::public.${q(table)}, $1::jsonb))${w.length ? ` where ${w.join(' and ')}` : ''} returning u.*`
      sql = wantRows ? `with m as (${upd}) ${selectSql(table, 'm', selectOnly(url), params)}` : upd
    } else if (method === 'DELETE') {
      const w = where(parseFilters(url).root, 'd', params)
      sql = `delete from public.${q(table)} d${w.length ? ` where ${w.join(' and ')}` : ''}`
    } else throw httpError(405, 'PGRST117', 'method not allowed')
  }
  return asRole(auth, ip, async (tx) => {
    const res = await tx.query(sql, params)
    if (method === 'GET' || wantRows) {
      const rows = res.rows.map((r) => r.j)
      if (single) {
        if (rows.length !== 1) return { status: 406, body: { code: 'PGRST116', message: 'JSON object requested, multiple (or no) rows returned', details: `The result contains ${rows.length} rows`, hint: null } }
        return { status: method === 'POST' ? 201 : 200, body: rows[0] }
      }
      return { status: method === 'POST' ? 201 : 200, body: rows }
    }
    return { status: method === 'POST' ? 201 : 204 }
  })
}

// ---------------------------------------------------------------- Realtime stand-in
let lastMessage = 0
const subscribers = new Map()   // phoenix topic -> Set<{ ws, vsn2, joinRef }>
async function flushRealtime() {
  const { rows } = await db.query('select id, topic, event, payload from realtime.messages where id > $1 order by id', [lastMessage])
  for (const m of rows) {
    lastMessage = Number(m.id)
    for (const s of subscribers.get(`realtime:${m.topic}`) ?? []) {
      const payload = { type: 'broadcast', event: m.event, payload: m.payload }
      send(s, `realtime:${m.topic}`, 'broadcast', payload, null)
    }
  }
  if (rows.length && lastMessage % 50 === 0) await db.query(`delete from realtime.messages where inserted_at < now() - interval '2 minutes'`)
}
function send(s, topic, event, payload, ref) {
  if (s.ws.readyState !== 1) return
  s.ws.send(JSON.stringify(s.vsn2 ? [s.joinRef ?? null, ref, topic, event, payload] : { topic, event, payload, ref, join_ref: s.joinRef ?? null }))
}
const wss = new WebSocketServer({ noServer: true })
wss.on('connection', (ws, req) => {
  const vsn2 = new URL(req.url, 'http://x').searchParams.get('vsn') !== '1.0.0'
  const mine = new Set()
  ws.on('message', (raw) => {
    let topic, event, payload, ref, joinRef
    try {
      const m = JSON.parse(raw.toString())
      if (Array.isArray(m)) [joinRef, ref, topic, event, payload] = m; else ({ topic, event, payload, ref, join_ref: joinRef } = m)
    } catch { return }
    const me = { ws, vsn2, joinRef }
    if (event === 'phx_join') {
      if (!subscribers.has(topic)) subscribers.set(topic, new Set())
      subscribers.get(topic).add(me); mine.add([topic, me])
      send(me, topic, 'phx_reply', { status: 'ok', response: { postgres_changes: [] } }, ref)
    } else if (event === 'heartbeat') send(me, 'phoenix', 'phx_reply', { status: 'ok', response: {} }, ref)
    else if (event === 'phx_leave') {
      for (const [t, s] of [...mine]) if (t === topic) { subscribers.get(t)?.delete(s); mine.delete([t, s]) }
      send(me, topic, 'phx_reply', { status: 'ok', response: {} }, ref)
    }
  })
  ws.on('close', () => { for (const [t, s] of mine) subscribers.get(t)?.delete(s) })
})

// ---------------------------------------------------------------- HTTP
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.ico': 'image/x-icon' }
const MAX_BODY = 12 * 1024 * 1024
const readRaw = (req) => new Promise((resolve, reject) => {
  const chunks = []; let size = 0
  req.on('data', (c) => { size += c.length; if (size > MAX_BODY) { reject(Object.assign(new Error('payload too large'), { status: 413, storage: { statusCode: '413', error: 'Payload too large', message: 'The object exceeded the maximum allowed size' } })); req.destroy(); return } chunks.push(c) })
  req.on('end', () => resolve(Buffer.concat(chunks))); req.on('error', reject)
})
const readBody = async (req) => (await readRaw(req)).toString()
const json = (res, status, body, extra = {}) => {
  const text = status === 204 || body === undefined ? '' : JSON.stringify(body, (_k, v) => (typeof v === 'bigint' ? Number(v) : v))
  res.writeHead(status, { 'content-type': 'application/json', 'access-control-allow-origin': '*', ...extra }); res.end(text)
}
const authError = (res, status, code, msg) => json(res, status, { code: status, error_code: code, msg, message: msg, error: code, error_description: msg })

async function handleAuth(req, res, url, body) {
  const route = url.pathname.replace('/auth/v1', '')
  const b = body ? JSON.parse(body) : {}
  if (route === '/signup' && req.method === 'POST') {
    const email = String(b.email ?? '').trim().toLowerCase(), password = String(b.password ?? '')
    if (!/^[^@\s]+@[^@\s]+$/.test(email)) return authError(res, 422, 'validation_failed', 'Unable to validate email address: invalid format')
    if (password.length < 6) return authError(res, 422, 'weak_password', 'Password should be at least 6 characters.')
    if (users.has(email)) return authError(res, 422, 'user_already_exists', 'User already registered')
    return json(res, 200, session(await createUser(email, password)))
  }
  if (route === '/token' && req.method === 'POST') {
    const grant = url.searchParams.get('grant_type')
    if (grant === 'password') {
      const u = users.get(String(b.email ?? '').trim().toLowerCase())
      if (!u || u.password !== b.password) return authError(res, 400, 'invalid_credentials', 'Invalid login credentials')
      return json(res, 200, session(u))
    }
    if (grant === 'refresh_token') {
      const id = refreshTokens.get(b.refresh_token)
      const u = [...users.values()].find((x) => x.id === id)
      if (!u) return authError(res, 400, 'refresh_token_not_found', 'Invalid Refresh Token: Refresh Token Not Found')
      refreshTokens.delete(b.refresh_token)
      return json(res, 200, session(u))
    }
    return authError(res, 400, 'validation_failed', 'unsupported grant type')
  }
  if (route === '/user' && req.method === 'GET') {
    const c = verify((req.headers.authorization ?? '').replace(/^Bearer /i, ''))
    const u = c && [...users.values()].find((x) => x.id === c.sub)
    return u ? json(res, 200, userJson(u)) : authError(res, 401, 'bad_jwt', 'invalid JWT')
  }
  if (route === '/logout') return json(res, 204)
  if (route === '/settings') return json(res, 200, { external: { email: true }, disable_signup: false, mailer_autoconfirm: true })
  return authError(res, 404, 'not_found', 'not found')
}

// ---------------------------------------------------------------- Storage stand-in (the slide-backgrounds bucket)
// Same rules as migration 9 and the bucket settings: public read, JPEG/PNG/WebP only, 5 MB, writes only inside your own folder.
const BUCKET = 'slide-backgrounds'
const BUCKET_TYPES = ['image/jpeg', 'image/png', 'image/webp']
const BUCKET_MAX = 5 * 1024 * 1024
const objects = new Map()   // "<bucket>/<path>" -> { bytes, type }
const storageError = (res, status, error, message) => json(res, status, { statusCode: String(status), error, message })

function parseMultipart(buf, contentType) {
  const m = /boundary=(?:"([^"]+)"|([^;]+))/i.exec(contentType ?? '')
  if (!m) return []
  const boundary = Buffer.from(`--${m[1] ?? m[2]}`)
  const parts = []
  let pos = buf.indexOf(boundary)
  while (pos !== -1) {
    const next = buf.indexOf(boundary, pos + boundary.length)
    if (next === -1) break
    let chunk = buf.subarray(pos + boundary.length, next)
    if (chunk[0] === 13 && chunk[1] === 10) chunk = chunk.subarray(2)
    if (chunk.length >= 2 && chunk[chunk.length - 2] === 13 && chunk[chunk.length - 1] === 10) chunk = chunk.subarray(0, chunk.length - 2)
    const split = chunk.indexOf('\r\n\r\n')
    if (split !== -1) {
      const head = chunk.subarray(0, split).toString('latin1')
      parts.push({
        name: /name="([^"]*)"/i.exec(head)?.[1] ?? '', filename: /filename="([^"]*)"/i.exec(head)?.[1],
        type: /content-type:\s*([^\r\n]+)/i.exec(head)?.[1]?.trim(), body: chunk.subarray(split + 4),
      })
    }
    pos = next
  }
  return parts
}

async function handleStorage(req, res, url) {
  const rest = decodeURIComponent(url.pathname.replace('/storage/v1/', ''))
  const claims = verify((req.headers.authorization ?? '').replace(/^Bearer /i, ''))
  const me = claims?.role === 'authenticated' ? claims.sub : null

  if (req.method === 'GET' && rest.startsWith('object/public/')) {
    const key = rest.slice('object/public/'.length)
    const o = objects.get(key)
    if (!o) return storageError(res, 404, 'not_found', 'Object not found')
    res.writeHead(200, { 'content-type': o.type, 'content-length': o.bytes.length, 'cache-control': 'public, max-age=300', 'x-content-type-options': 'nosniff', 'access-control-allow-origin': '*' })
    return res.end(o.bytes)
  }

  const m = /^object\/([^/]+)(?:\/(.+))?$/.exec(rest)
  if (!m) return storageError(res, 404, 'not_found', 'Not found')
  const [, bucket, path] = m
  if (bucket !== BUCKET) return storageError(res, 404, 'Bucket not found', 'Bucket not found')
  // Stands in for the row level security policy: you may only touch files in a folder named after your own user id.
  const mine = (p) => me !== null && p.split('/').length >= 2 && p.split('/')[0] === me
  const denied = () => storageError(res, 403, 'Unauthorized', 'new row violates row-level security policy')

  if (req.method === 'POST' && path) {
    if (!me || !mine(path)) { await readRaw(req).catch(() => null); return denied() }
    const file = parseMultipart(await readRaw(req), req.headers['content-type']).find((p) => p.filename !== undefined)
    if (!file) return storageError(res, 400, 'invalid_request', 'No file was sent')
    if (!BUCKET_TYPES.includes(file.type)) return storageError(res, 415, 'invalid_mime_type', `mime type ${file.type} is not supported`)
    if (file.body.length > BUCKET_MAX) return storageError(res, 413, 'Payload too large', 'The object exceeded the maximum allowed size')
    if (objects.has(`${BUCKET}/${path}`) && req.headers['x-upsert'] !== 'true') return storageError(res, 409, 'Duplicate', 'The resource already exists')
    objects.set(`${BUCKET}/${path}`, { bytes: file.body, type: file.type })
    return json(res, 200, { Id: randomUUID(), Key: `${BUCKET}/${path}` })
  }
  if (req.method === 'DELETE' && !path) {
    if (!me) return denied()
    const names = (JSON.parse(await readBody(req)).prefixes ?? []).filter((p) => typeof p === 'string')
    const removed = names.filter((p) => mine(p) && objects.delete(`${BUCKET}/${p}`))
    return json(res, 200, removed.map((name) => ({ name, bucket_id: BUCKET })))
  }
  return storageError(res, 405, 'not_supported', 'This demo supports upload, public read and remove only')
}

async function serveStatic(req, res, url) {
  if (!existsSync(DIST)) { res.writeHead(503, { 'content-type': 'text/plain' }); return res.end('The app has not been built. Run: npm run demo') }
  const rel = normalize(decodeURIComponent(url.pathname)).replace(/^([/\\])+/, '')
  let file = join(DIST, rel)
  if (!file.startsWith(DIST)) { res.writeHead(403); return res.end() }
  try { if (!(await stat(file)).isFile()) throw new Error('dir') } catch { file = join(DIST, 'index.html') }   // single-page app fallback
  res.writeHead(200, { 'content-type': MIME[extname(file)] ?? 'application/octet-stream', 'cache-control': file.includes('assets') ? 'public, max-age=3600' : 'no-cache' })
  res.end(await readFile(file))
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`)
  const ip = (req.socket.remoteAddress ?? 'unknown').replace(/^::ffff:/, '')
  if (req.method === 'OPTIONS') { res.writeHead(204, { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }); return res.end() }
  try {
    if (url.pathname.startsWith('/storage/v1/')) return await handleStorage(req, res, url)
    if (url.pathname.startsWith('/auth/v1/')) return await handleAuth(req, res, url, await readBody(req))
    if (url.pathname.startsWith('/rest/v1/')) {
      const name = url.pathname.replace('/rest/v1/', '')
      const claims = verify((req.headers.authorization ?? '').replace(/^Bearer /i, ''))
      const auth = claims?.role === 'authenticated' ? claims : null
      const raw = await readBody(req)
      const body = raw ? JSON.parse(raw) : undefined
      const out = name.startsWith('rpc/') ? await rpc(name.slice(4), body, auth, ip)
        : await tableRequest(req.method, name, url, body, { prefer: req.headers.prefer, accept: req.headers.accept }, auth, ip)
      if (req.method !== 'GET') await flushRealtime().catch((e) => console.error('realtime flush failed:', e.message))
      return json(res, out.status, out.body)
    }
    return await serveStatic(req, res, url)
  } catch (e) {
    if (e.storage) return json(res, e.status, e.storage)
    if (!e.pgrst && !e.code) console.error(e)
    const { status, body } = pgError(e)
    if (req.method !== 'GET') await flushRealtime().catch(() => {})
    return json(res, status, body)
  }
})
server.on('upgrade', (req, socket, head) => {
  if (new URL(req.url, 'http://x').pathname.startsWith('/realtime/v1/websocket')) wss.handleUpgrade(req, socket, head, (ws) => wss.emit('connection', ws, req))
  else socket.destroy()
})

// ---------------------------------------------------------------- demo data
/** A 16:9 sample background drawn in code (no image library): violet to navy with the ECHO rings around a glowing dot. */
function makeDemoBackground(w = 960, h = 540) {
  const rowLen = 1 + w * 3
  const raw = Buffer.alloc(rowLen * h)
  const prev = Buffer.alloc(w * 3), cur = Buffer.alloc(w * 3)
  const cx = w * 0.18, cy = h * 0.5
  const clamp = (v) => Math.max(0, Math.min(255, Math.round(v)))
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const t = (x / w) * 0.65 + (y / h) * 0.35
      let r = 58 - 43 * t, g = 31 - 19 * t, b = 168 - 128 * t
      const d = Math.hypot((x - cx) / h, (y - cy) / h)               // distance from the dot, in screen heights
      for (const [radius, strength] of [[0.22, 1], [0.42, 0.65], [0.64, 0.4], [0.86, 0.22]]) {
        const k = Math.exp(-(((d - radius) / 0.011) ** 2)) * strength
        r += 150 * k; g += 120 * k; b += 255 * k
      }
      const glow = Math.exp(-((d / 0.045) ** 2))
      r += 210 * glow; g += 190 * glow; b += 235 * glow
      cur[x * 3] = clamp(r); cur[x * 3 + 1] = clamp(g); cur[x * 3 + 2] = clamp(b)
    }
    raw[y * rowLen] = 2                                               // PNG "Up" filter: smooth pictures compress far better
    for (let i = 0; i < w * 3; i++) raw[y * rowLen + 1 + i] = (cur[i] - prev[i]) & 255
    cur.copy(prev)
  }
  const chunk = (type, data) => {
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length)
    const body = Buffer.concat([Buffer.from(type, 'latin1'), data])
    const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(body) >>> 0)
    return Buffer.concat([len, body, crc])
  }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))])
}

async function seed() {
  const u = await createUser(DEMO_USER.email, DEMO_USER.password)
  const auth = { sub: u.id, role: 'authenticated' }
  const d = (bg = 'shineon') => ({ design: { background: bg } })   // Shine On is the default, as for any new slide
  // The closing slide uses an uploaded picture, so that option is visible too.
  const welcomePath = `${u.id}/${randomUUID()}.png`
  objects.set(`${BUCKET}/${welcomePath}`, { bytes: makeDemoBackground(), type: 'image/png' })
  const welcomeDesign = { design: { background: 'image', image_path: welcomePath, dim: 20 } }
  const slides = [
    ['heading', 'Welcome to the ECHO demo', { subtitle: 'Join on your phone and answer along', ...d() }],
    ['poll', 'Which feature should we ship first?', { options: ['Live polls', 'Quizzes', 'Word clouds', 'Q&A'], description: '', image_url: '', ...d('violet') }],
    ['word_cloud', 'One word to describe today', { max_entries: 3, max_length: 30, ...d() }],
    ['quiz', 'Which planet is closest to the Sun?', { options: ['Venus', 'Mercury', 'Mars', 'Earth'], description: '', image_url: '', time_limit: 20, points: 1000, speed_bonus: true, ...d() }, 1],
    ['quiz', 'How many sides does a hexagon have?', { options: ['5', '6', '7', '8'], description: 'Flat points, no speed bonus', image_url: '', time_limit: 15, points: 500, speed_bonus: false, ...d('violet') }, 1],
    ['scale', 'How confident are you about this demo?', { min: 1, max: 5, min_label: 'Not at all', max_label: 'Very', ...d() }],
    ['ranking', 'Rank these by importance', { items: ['Speed', 'Simplicity', 'Security', 'Price'], ...d() }],
    ['multi_poll', 'Which devices are you using?', { options: ['Phone', 'Tablet', 'Laptop'], description: '', image_url: '', max_choices: null, ...d('light') }],
    ['open_ended', 'What would you change?', { max_length: 280, max_entries: 1, show_names: true, ...d() }],
    ['qa', 'Ask us anything', { max_length: 200, allow_anonymous: true, ...d() }],
    ['heading', 'Thank you', { subtitle: 'Export the data from the control bar', ...welcomeDesign }],
  ]
  await asRole(auth, 'seed', async (tx) => {
    const p = await tx.query(`insert into public.presentations (owner_id, title, description) values ($1, 'ECHO product demo', 'A sample deck that uses every activity type') returning id`, [u.id])
    const pid = p.rows[0].id
    for (const [type, title, config, answer] of slides) {
      const r = await tx.query('select public.add_slide($1::uuid, $2::slide_type, $3, $4::jsonb) as id', [pid, type, title, JSON.stringify(config)])
      if (answer !== undefined) await tx.query('select public.save_slide($1::uuid, $2::slide_type, $3, $4::jsonb, $5::jsonb)', [r.rows[0].id, type, title, JSON.stringify(config), JSON.stringify({ correct: answer })])
    }
  })
}
await seed()

server.listen(PORT, '0.0.0.0', () => {
  const lan = Object.values(os.networkInterfaces()).flat().filter((i) => i && i.family === 'IPv4' && !i.internal).map((i) => i.address)
  console.log(`
ECHO demo is running (in-memory database, wiped when you stop it).

  Presenter:   http://localhost:${PORT}/admin
  Sign in:     ${DEMO_USER.email}  /  ${DEMO_USER.password}
  Participant: http://localhost:${PORT}/join
${lan.map((a) => `  On your network (phones): http://${a}:${PORT}/join`).join('\n')}

Press Ctrl+C to stop.`)
})
