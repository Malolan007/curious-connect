import { Trophy } from 'lucide-react'
import { cn } from '@/lib/utils'
import type { Leaderboard } from '@/types/results'
import type { SlideTheme } from '../slideTheme'

/** Top scorers on the big screen. Ties share a rank, so the list can show two number 2s. */
export function LeaderboardView({ board, theme }: { board: Leaderboard; theme: SlideTheme }) {
  return (
    <section aria-label="Leaderboard" className="flex min-h-0 w-[34%] shrink-0 flex-col">
      <h3 className="mb-[1.2cqw] flex items-center gap-[1cqw] font-display text-[2.4cqw] font-bold">
        <Trophy className="size-[2.4cqw] text-lilac" aria-hidden /> Leaderboard
      </h3>
      {board.entries.length === 0
        ? <p className={cn('text-[1.8cqw]', theme.muted)}>No scores yet.</p>
        : (
          <ol className="flex min-h-0 flex-1 flex-col justify-center gap-[0.9cqw]">
            {board.entries.map((e, i) => (
              <li key={`${e.rank}-${e.name}-${i}`} className={cn('flex items-center gap-[1.2cqw] rounded-[1cqw] px-[1.2cqw] py-[0.8cqw] text-[2cqw]', theme.bar)}>
                <span className={cn('grid size-[3.2cqw] shrink-0 place-items-center rounded-[0.8cqw] text-[1.7cqw] font-bold', e.rank === 1 ? 'bg-go text-white' : theme.badge)}>{e.rank}</span>
                <span className="min-w-0 flex-1 truncate">{e.name}</span>
                <span className="shrink-0 font-bold tabular-nums">{e.points}</span>
              </li>
            ))}
          </ol>
        )}
    </section>
  )
}
