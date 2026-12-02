import { Check } from 'lucide-react'
import { cn } from '@/lib/utils'
import type { SlideTheme } from '../slideTheme'

interface Props {
  options: string[]
  counts: number[]
  /** Poll/quiz: share of all answers. Multiple selection: share of people, so bars can exceed 100% in total. */
  total: number
  theme: SlideTheme
  /** Quiz only: index of the correct option once revealed. Other options are dimmed. */
  correct?: number | null
}

export function BarResults({ options, counts, total, theme, correct = null }: Props) {
  const revealed = correct !== null && correct !== undefined
  return (
    <ul className="flex min-h-0 flex-1 flex-col justify-center gap-[1.4cqw]">
      {options.map((label, i) => {
        const n = counts[i] ?? 0
        const pct = total > 0 ? Math.round((n / total) * 100) : 0
        const isCorrect = revealed && correct === i
        return (
          <li key={i} className={cn('transition-opacity duration-500', revealed && !isCorrect && 'opacity-50')}>
            <div className="mb-[0.5cqw] flex items-baseline justify-between gap-[2cqw] text-[2.2cqw]">
              <span className="flex min-w-0 items-center gap-[1cqw]">
                <span className={cn('grid size-[3cqw] shrink-0 place-items-center rounded-[0.8cqw] text-[1.6cqw] font-bold', isCorrect ? 'bg-go text-white' : theme.badge)}>
                  {isCorrect ? <Check className="size-[2cqw]" aria-label="Correct answer" /> : String.fromCharCode(65 + i)}
                </span>
                <span className="truncate">{label}</span>
              </span>
              <span className="shrink-0 tabular-nums">{pct}% <span className={cn('text-[1.7cqw]', theme.muted)}>({n})</span></span>
            </div>
            <div className={cn('h-[2.6cqw] overflow-hidden rounded-[1.3cqw]', theme.bar)} role="img" aria-label={`${label}: ${n} responses, ${pct} percent`}>
              <div className={cn('h-full rounded-[1.3cqw] transition-[width] duration-700 ease-out', isCorrect ? 'bg-go' : 'bg-lilac')} style={{ width: `${pct}%` }} />
            </div>
          </li>
        )
      })}
    </ul>
  )
}
