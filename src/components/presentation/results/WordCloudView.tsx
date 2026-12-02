import CloudLayout from 'd3-cloud'
import { useMemo } from 'react'
import type { WordCount } from '@/types/results'
import { cn } from '@/lib/utils'
import type { SlideTheme } from '../slideTheme'

const W = 1000, H = 520
const COLOURS = ['#b9a4ff', '#ffffff', '#7ee2b0', '#ffd27a', '#8fb8ff', '#ff9ec1']

/** Word size grows with frequency (square-root scale so one popular word does not shrink the rest). */
export function wordSizes(words: WordCount[], min = 22, max = 120): Array<WordCount & { size: number }> {
  const top = Math.max(1, ...words.map((w) => w.count))
  return words.map((w) => ({ ...w, size: Math.round(min + (max - min) * Math.sqrt(w.count / top)) }))
}

/** Small seeded generator so the layout is the same on every refresh and words do not jump around. */
function seeded(seed = 7) {
  let s = seed
  return () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646 }
}

type Placed = { text: string; count: number; size: number; x: number; y: number }
const FONT = "'Bricolage Grotesque Variable', 'Figtree Variable', sans-serif"

/** Synchronous layout with d3-cloud 2 (sprite masks). Throws where no canvas is available to measure text. */
function layoutWords(sized: Array<WordCount & { size: number }>): Placed[] {
  const layout = new CloudLayout().size([W, H]).overflow(false).random(seeded())
  const sprites = [...sized].sort((a, b) => b.size - a.size)
    .map((w) => layout.getSprite(w.text, { size: w.size, datum: w, font: FONT, weight: 700, padding: 8, rotate: 0 }))
    .filter((sp): sp is NonNullable<typeof sp> => sp !== null)
  const placed: Placed[] = []
  for (const sprite of sprites) {
    const word = layout.place(sprite)
    if (word) placed.push({ text: word.datum.text, count: word.datum.count, size: word.size, x: word.x, y: word.y })
  }
  return placed
}

export function WordCloudView({ words, theme }: { words: WordCount[]; theme: SlideTheme }) {
  // Re-layout only when the words or counts actually change, not whenever a refresh returns a new array.
  const key = words.map((w) => `${w.text}:${w.count}`).join('|')
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const sized = useMemo(() => wordSizes(words), [key])
  // null = layout unavailable (no canvas, or an error): a simple wrapped layout is used instead.
  const placed = useMemo<Placed[] | null>(() => {
    if (sized.length === 0) return []
    try { return layoutWords(sized) } catch { return null }
  }, [sized])

  if (sized.length === 0) return <p className={cn('m-auto text-[2.4cqw]', theme.muted)}>Waiting for the first word…</p>

  const label = `Word cloud of ${sized.length} words`
  if (placed && placed.length > 0) {
    return (
      <svg viewBox={`${-W / 2} ${-H / 2} ${W} ${H}`} className="min-h-0 w-full flex-1" role="img" aria-label={label}>
        {placed.map((w, i) => (
          <text key={w.text} textAnchor="middle" dominantBaseline="central" fontSize={w.size} fontWeight={700}
            fill={COLOURS[i % COLOURS.length]} fontFamily="'Bricolage Grotesque Variable','Figtree Variable',sans-serif"
            style={{ transform: `translate(${w.x}px, ${w.y}px)`, transition: 'transform 600ms ease, font-size 600ms ease' }}>
            {w.text}<title>{`${w.text}: ${w.count}`}</title>
          </text>
        ))}
      </svg>
    )
  }
  return (
    <ul className="m-auto flex max-h-full flex-wrap items-center justify-center gap-x-[2cqw] gap-y-[0.5cqw] overflow-hidden" aria-label={label}>
      {sized.map((w, i) => (
        <li key={w.text} className="font-display font-bold leading-tight" style={{ fontSize: `${(w.size / 1000) * 100 * 0.9}cqw`, color: COLOURS[i % COLOURS.length] }} title={`${w.text}: ${w.count}`}>{w.text}</li>
      ))}
    </ul>
  )
}
