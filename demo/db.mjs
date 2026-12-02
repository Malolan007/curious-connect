// In-memory Postgres (PGlite, WebAssembly, runs inside this Node process). No server, no port, no other database is touched.
// Everything is lost when the process exits.
import { PGlite } from '@electric-sql/pglite'
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto'
import { readFileSync, readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { join, dirname } from 'node:path'

export const supabaseDir = join(dirname(fileURLToPath(import.meta.url)), '..', 'supabase')

/** A fresh in-memory database with the Supabase stand-in and every migration applied. */
export async function freshDb() {
  const db = new PGlite({ extensions: { pgcrypto } })
  await db.exec(readFileSync(join(supabaseDir, 'tests', '00_supabase_shim.sql'), 'utf8'))
  for (const f of readdirSync(join(supabaseDir, 'migrations')).filter((n) => n.endsWith('.sql')).sort()) {
    await db.exec(readFileSync(join(supabaseDir, 'migrations', f), 'utf8'))
  }
  return db
}
