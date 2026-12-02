// Builds the app for the demo: same-origin API, output in demo/dist. Does not touch the normal dist/ folder.
import { build } from 'vite'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
process.env.VITE_SUPABASE_URL = 'same-origin'
process.env.VITE_SUPABASE_ANON_KEY = 'demo-anon-key'     // not a secret: the demo server ignores it
await build({ root, logLevel: 'warn', build: { outDir: join(root, 'demo', 'dist'), emptyOutDir: true } })
console.log('Built the app into demo/dist')
