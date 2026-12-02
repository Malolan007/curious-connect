import { cn } from '@/lib/utils'
import type { SlideTheme } from '../slideTheme'

interface ScaleProps { min: number; max: number; counts: number[]; average: number | null; minLabel: string; maxLabel: string; theme: SlideTheme }

export function ScaleResults({ min, counts, average, minLabel, maxLabel, theme }: ScaleProps) {
  const top = Math.max(1, ...counts)
  return (
    <div className="flex min-h-0 flex-1 items-center gap-[4cqw]">
      <div className="flex h-full min-h-0 flex-1 flex-col justify-end">
        <div className="flex min-h-0 flex-1 items-end gap-[1.2cqw]" role="img" aria-label={`Rating distribution: ${counts.map((c, i) => `${min + i}: ${c}`).join(', ')}`}>
          {counts.map((c, i) => (
            <div key={i} className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-[0.5cqw]">
              <span className="text-[1.9cqw] tabular-nums">{c}</span>
              <div className="w-full rounded-t-[0.8cqw] bg-lilac transition-[height] duration-700 ease-out" style={{ height: `${(c / top) * 75}%`, minHeight: c > 0 ? '0.6cqw' : '0.2cqw', opacity: c > 0 ? 1 : 0.3 }} />
              <span className="text-[2.2cqw] font-bold">{min + i}</span>
            </div>
          ))}
        </div>
        <div className={cn('mt-[1cqw] flex justify-between text-[1.7cqw]', theme.muted)}><span>{minLabel}</span><span>{maxLabel}</span></div>
      </div>
      <div className="shrink-0 text-center">
        <p className="font-display text-[10cqw] font-bold leading-none tabular-nums">{average === null ? '–' : average.toFixed(1)}</p>
        <p className={cn('mt-[0.8cqw] text-[2cqw]', theme.muted)}>average</p>
      </div>
    </div>
  )
}

export function RankingResults({ items, points, avgPosition, theme }: { items: string[]; points: number[]; avgPosition: Array<number | null>; theme: SlideTheme }) {
  const order = items.map((label, i) => ({ label, i, pts: points[i] ?? 0, avg: avgPosition[i] ?? null }))
    .sort((a, b) => b.pts - a.pts || a.i - b.i)
  const top = Math.max(1, ...order.map((o) => o.pts))
  return (
    <ol className="flex min-h-0 flex-1 flex-col justify-center gap-[1.3cqw]">
      {order.map((o, rank) => (
        <li key={o.i} className={cn('flex items-center gap-[1.6cqw] rounded-[1.2cqw] border px-[1.6cqw] py-[1cqw]', theme.row)}>
          <span className={cn('grid size-[3.6cqw] shrink-0 place-items-center rounded-full text-[2cqw] font-bold', theme.badge)}>{rank + 1}</span>
          <span className="w-[26%] shrink-0 truncate text-[2.2cqw]">{o.label}</span>
          <div className={cn('h-[2.2cqw] flex-1 overflow-hidden rounded-full', theme.bar)} role="img" aria-label={`${o.label}: ${o.pts} points`}>
            <div className="h-full rounded-full bg-lilac transition-[width] duration-700 ease-out" style={{ width: `${(o.pts / top) * 100}%` }} />
          </div>
          <span className="w-[14cqw] shrink-0 text-right text-[1.7cqw] tabular-nums">{o.pts} pts{o.avg !== null && <span className={theme.muted}> · avg {o.avg.toFixed(1)}</span>}</span>
        </li>
      ))}
    </ol>
  )
}
