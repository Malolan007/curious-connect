import { Check, X } from 'lucide-react'
import { cn } from '@/lib/utils'
import type { QuizResult } from '@/types/participant'

/** Shown on the phone only after the presenter reveals a quiz answer. The server decides correctness and points. */
export function QuizResultCard({ result, options }: { result: QuizResult; options: string[] }) {
  const tone = !result.answered ? 'bg-ink-2 text-white/80' : result.correct ? 'bg-go/15 text-[#7ee2b0]' : 'bg-[#ff8da0]/10 text-[#ffb3c0]'
  const heading = !result.answered ? 'No answer received' : result.correct ? 'Correct!' : 'Not quite'
  const Icon = result.correct ? Check : X
  const right = result.correct_option !== null ? options[result.correct_option] : undefined
  return (
    <section aria-label="Your result" className={cn('space-y-2 rounded-2xl p-4', tone)}>
      <p role="status" className="flex items-center gap-2 font-display text-2xl font-bold">
        {result.answered && <Icon className="size-6" aria-hidden />}{heading}
      </p>
      {result.answered && <p className="text-lg">+{result.points} {result.points === 1 ? 'point' : 'points'}</p>}
      {!result.correct && right !== undefined && <p className="text-sm text-white/70">The answer was <strong className="text-white">{right}</strong>.</p>}
      <p className="text-sm text-white/70">
        {result.total_points} {result.total_points === 1 ? 'point' : 'points'} in total
        {result.rank !== null && <> · rank {result.rank} of {result.players}</>}
      </p>
    </section>
  )
}
