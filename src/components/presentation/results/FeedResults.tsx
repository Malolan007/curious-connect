import { ThumbsUp, X } from 'lucide-react'
import type { FeedItem, QaItem } from '@/types/results'
import { cn } from '@/lib/utils'
import type { SlideTheme } from '../slideTheme'

interface Props<T> { items: T[]; theme: SlideTheme; moderating: boolean; onRemove: (id: string) => void }

function RemoveButton({ onClick, label }: { onClick: () => void; label: string }) {
  return (
    <button type="button" onClick={onClick} aria-label={label}
      className="pointer-events-auto absolute right-[0.8cqw] top-[0.8cqw] grid size-[3.2cqw] place-items-center rounded-full bg-stop text-white shadow hover:brightness-110">
      <X className="size-[2cqw]" aria-hidden />
    </button>
  )
}

export function OpenEndedResults({ items, theme, moderating, onRemove }: Props<FeedItem>) {
  if (items.length === 0) return <p className={cn('m-auto text-[2.4cqw]', theme.muted)}>Waiting for the first answer…</p>
  return (
    <ul className="grid min-h-0 flex-1 auto-rows-min grid-cols-2 content-start gap-[1.4cqw] overflow-hidden">
      {items.slice(0, 10).map((it) => (
        <li key={it.id} className={cn('relative rounded-[1.2cqw] border px-[1.8cqw] py-[1.2cqw]', theme.row)}>
          <p className="line-clamp-3 break-words text-[2.1cqw] leading-snug">{it.text}</p>
          {it.name && <p className={cn('mt-[0.4cqw] text-[1.5cqw]', theme.muted)}>{it.name}</p>}
          {moderating && <RemoveButton onClick={() => onRemove(it.id)} label={`Remove answer: ${it.text}`} />}
        </li>
      ))}
    </ul>
  )
}

export function QaResults({ items, theme, moderating, onRemove }: Props<QaItem>) {
  if (items.length === 0) return <p className={cn('m-auto text-[2.4cqw]', theme.muted)}>Waiting for the first question…</p>
  return (
    <ul className="flex min-h-0 flex-1 flex-col gap-[1.2cqw] overflow-hidden">
      {items.slice(0, 6).map((q) => (
        <li key={q.id} className={cn('relative flex items-center gap-[2cqw] rounded-[1.2cqw] border px-[2cqw] py-[1.2cqw]', theme.row)}>
          <span className={cn('flex w-[7cqw] shrink-0 flex-col items-center text-[1.9cqw] font-bold tabular-nums', theme.badge, 'rounded-[1cqw] py-[0.6cqw]')}>
            <ThumbsUp className="size-[2.2cqw]" aria-hidden />{q.upvotes}<span className="sr-only"> upvotes</span>
          </span>
          <div className="min-w-0 flex-1 pr-[3cqw]">
            <p className="line-clamp-2 break-words text-[2.3cqw] leading-snug">{q.text}</p>
            <p className={cn('mt-[0.3cqw] text-[1.5cqw]', theme.muted)}>{q.author ?? 'Anonymous'}</p>
          </div>
          {moderating && <RemoveButton onClick={() => onRemove(q.id)} label={`Remove question: ${q.text}`} />}
        </li>
      ))}
    </ul>
  )
}
