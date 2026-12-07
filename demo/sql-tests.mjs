// Runs supabase/tests/0N_*.sql against a fresh in-memory PGlite (no server, no connection to any other database).
// psql runs each statement in its own transaction; a multi-statement string would share one, so statements are split here.
// Usage: node demo/sql-tests.mjs [01 02 ...]
import { freshDb, supabaseDir } from './db.mjs'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

const root = supabaseDir

/** Splits SQL on top-level semicolons, respecting quotes, dollar quotes and comments. Drops psql backslash lines. */
export function splitStatements(sql) {
  const out = []
  let cur = '', i = 0
  const n = sql.length
  while (i < n) {
    const c = sql[i], d = sql[i + 1]
    if (cur.replace(/--.*$/gm, '').trim() === '' && c === '\\') { while (i < n && sql[i] !== '\n') i++; continue }          // \set, \echo ...
    if (c === '-' && d === '-') { while (i < n && sql[i] !== '\n') { cur += sql[i]; i++ } continue }
    if (c === "'") { cur += c; i++; while (i < n) { cur += sql[i]; if (sql[i] === "'") { if (sql[i + 1] === "'") { cur += sql[++i] } else break } i++ } i++; continue }
    if (c === '$') {
      const m = /^\$[A-Za-z_]*\$/.exec(sql.slice(i))
      if (m) { const end = sql.indexOf(m[0], i + m[0].length); const stop = end < 0 ? n : end + m[0].length; cur += sql.slice(i, stop); i = stop; continue }
    }
    if (c === ';') { if (cur.trim()) out.push(cur.trim()); cur = ''; i++; continue }
    cur += c; i++
  }
  if (cur.replace(/--.*$/gm, '').trim()) out.push(cur.trim())
  return out
}

if (process.argv[1]?.endsWith('sql-tests.mjs')) {
  const want = process.argv.slice(2)
  const files = readdirSync(join(root, 'tests')).filter((f) => /^0[1-9]_.*\.sql$/.test(f)).sort().filter((f) => !want.length || want.includes(f.slice(0, 2)))
  let failed = 0
  for (const f of files) {
    const db = await freshDb()
    const stmts = splitStatements(readFileSync(join(root, 'tests', f), 'utf8'))
    let n = 0
    try {
      // PGlite runs in WebAssembly with a millisecond clock, so two statements in the same millisecond share a timestamp and
      // tests that check "newest first" become flaky. Real PostgreSQL has microseconds. A 2 ms pause gives each statement its own.
      for (const s of stmts) { n++; await db.exec(s); await new Promise((r) => setTimeout(r, 2)) }
      console.log(`PASS ${f} (${stmts.length} statements)`)
    } catch (e) {
      failed++
      console.log(`FAIL ${f} at statement ${n}/${stmts.length}\n  ${String(e.message).split('\n')[0]}\n  ${stmts[n - 1].replace(/\s+/g, ' ').slice(0, 220)}`)
    }
    await db.close()
  }
  // Shared case list: the database validator must agree with the list (the browser validator is checked against the same list in npm test).
  if (!want.length || want.includes('07')) {
    const cases = JSON.parse(readFileSync(join(root, 'tests', 'background-cases.json'), 'utf8'))
    const db = await freshDb()
    const wrong = []
    for (const c of cases) {
      const r = await db.query(`select public.validate_slide_config('heading', $1::jsonb) as msg`, [JSON.stringify({ subtitle: '', design: c.design })])
      if ((r.rows[0].msg === null) !== c.valid) wrong.push(`${c.name}: expected ${c.valid ? 'valid' : 'invalid'}, database said ${r.rows[0].msg ?? 'valid'}`)
    }
    await db.close()
    if (wrong.length) { failed++; console.log(`FAIL background-cases.json (${wrong.length} of ${cases.length})\n  ${wrong.join('\n  ')}`) }
    else console.log(`PASS background-cases.json (${cases.length} cases agree with validate_slide_config)`)
  }
  process.exit(failed ? 1 : 0)
}
