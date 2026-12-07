// Emits SQL that checks the client-side (Zod) and database validators agree.
// Invariant 1: anything the client accepts, the database accepts (no surprise save failures).
// Invariant 2: cases marked `reject` are refused by the database too.
import { newDraftSlide, validateSlide, type Slide } from '../src/lib/slideConfig'
import type { SlideType } from '../src/types/slides'
import backgroundCases from '../supabase/tests/background-cases.json'

interface Case { type: SlideType; config: Record<string, unknown>; reject?: boolean }
const opts = (n: number) => Array.from({ length: n }, (_, i) => `Option ${i + 1}`)
const d = (t: SlideType) => newDraftSlide(t, 'p', 's', 0).config as unknown as Record<string, unknown>

const cases: Case[] = [
  // every default
  ...(['heading', 'text', 'image', 'word_cloud', 'poll', 'multi_poll', 'quiz', 'open_ended', 'qa', 'scale', 'ranking'] as SlideType[])
    .map((type) => ({ type, config: d(type) })),
  // option lists
  { type: 'poll', config: { ...d('poll'), options: opts(10) } },
  { type: 'poll', config: { ...d('poll'), options: opts(11) }, reject: true },
  { type: 'poll', config: { ...d('poll'), options: ['only one'] }, reject: true },
  { type: 'poll', config: { ...d('poll'), options: ['a', '   '] }, reject: true },
  { type: 'poll', config: { ...d('poll'), options: ['a', 'x'.repeat(120)] } },
  { type: 'poll', config: { ...d('poll'), options: ['a', 'x'.repeat(121)] }, reject: true },
  { type: 'ranking', config: { ...d('ranking'), items: opts(2) } },
  { type: 'ranking', config: { ...d('ranking'), items: opts(1) }, reject: true },
  // multi poll
  { type: 'multi_poll', config: { ...d('multi_poll'), options: opts(3), max_choices: 3 } },
  { type: 'multi_poll', config: { ...d('multi_poll'), options: opts(3), max_choices: 4 }, reject: true },
  { type: 'multi_poll', config: { ...d('multi_poll'), max_choices: 0 }, reject: true },
  // quiz
  { type: 'quiz', config: { ...d('quiz'), time_limit: 5, points: 0 } },
  { type: 'quiz', config: { ...d('quiz'), time_limit: 300, points: 10000 } },
  { type: 'quiz', config: { ...d('quiz'), time_limit: 4 }, reject: true },
  { type: 'quiz', config: { ...d('quiz'), time_limit: 301 }, reject: true },
  { type: 'quiz', config: { ...d('quiz'), time_limit: 20.5 }, reject: true },
  { type: 'quiz', config: { ...d('quiz'), points: 10001 }, reject: true },
  { type: 'quiz', config: { ...d('quiz'), points: -1 }, reject: true },
  { type: 'quiz', config: { ...d('quiz'), time_limit: null }, reject: true },
  // scale
  { type: 'scale', config: { ...d('scale'), min: 0, max: 10 } },
  { type: 'scale', config: { ...d('scale'), min: 1, max: 2 } },
  { type: 'scale', config: { ...d('scale'), min: 3, max: 3 }, reject: true },
  { type: 'scale', config: { ...d('scale'), min: 0, max: 11 }, reject: true },
  { type: 'scale', config: { ...d('scale'), min: -1, max: 5 }, reject: true },
  // limits
  { type: 'word_cloud', config: { ...d('word_cloud'), max_entries: 10, max_length: 100 } },
  { type: 'word_cloud', config: { ...d('word_cloud'), max_entries: 11 }, reject: true },
  { type: 'word_cloud', config: { ...d('word_cloud'), max_length: 4 }, reject: true },
  { type: 'open_ended', config: { ...d('open_ended'), max_length: 1000, max_entries: 20 } },
  { type: 'open_ended', config: { ...d('open_ended'), max_length: 1001 }, reject: true },
  { type: 'open_ended', config: { ...d('open_ended'), max_entries: 0 }, reject: true },
  { type: 'qa', config: { ...d('qa'), max_length: 20 } },
  { type: 'qa', config: { ...d('qa'), max_length: 19 }, reject: true },
  // urls (padding is allowed on both sides because the client trims for display)
  { type: 'image', config: { ...d('image'), url: 'https://example.com/a.png' } },
  { type: 'image', config: { ...d('image'), url: '  https://example.com/a.png  ' } },
  { type: 'image', config: { ...d('image'), url: 'http://example.com/a.png' }, reject: true },
  { type: 'image', config: { ...d('image'), url: 'javascript:alert(1)' }, reject: true },
  { type: 'image', config: { ...d('image'), url: 'https://exa mple.com' }, reject: true },
  { type: 'poll', config: { ...d('poll'), image_url: 'ftp://x.test/a.png' }, reject: true },
  // design
  { type: 'heading', config: { ...d('heading'), design: { background: 'light' } } },
  { type: 'heading', config: { ...d('heading'), design: { background: 'pink' } }, reject: true },
  // uploaded backgrounds: the shared list used by the unit tests and the in-memory demo database too
  ...backgroundCases.map((c: { design: unknown; valid: boolean }) => ({ type: 'heading' as SlideType, config: { ...d('heading'), design: c.design }, reject: !c.valid })),
]

const esc = (s: string) => s.replace(/'/g, "''")
const lines: string[] = []
cases.forEach((c, i) => {
  const slide = { ...newDraftSlide(c.type, 'p', 's', 0), config: c.config, answer: c.type === 'quiz' ? 0 : null } as unknown as Slide
  const clientValid = Object.keys(validateSlide(slide)).length === 0
  if (c.reject && clientValid) throw new Error(`case ${i} (${c.type}) is marked reject but the client accepts it`)
  lines.push(`select pg_temp.parity(${i}, '${c.type}', '${esc(JSON.stringify(c.config))}', ${clientValid}, ${!!c.reject});`)
})
console.log(lines.join('\n'))
